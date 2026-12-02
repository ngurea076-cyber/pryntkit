import { createHash, randomBytes } from "node:crypto";
import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { AuditService } from "../audit/audit.service.js";
import { publishedOrPrivate } from "../catalog/catalog.service.js";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { CampaignsService, type Quote } from "../marketing/campaigns.service.js";
import { CAPACITY_PACKAGES, type CapacityPackageKey } from "../events/capacity-packages.js";
import { enqueueCapacityEvents, enqueueWebhook } from "../events/webhooks.service.js";
import { EntitlementsService } from "./entitlements.service.js";
import { PaystackClient, PaystackError, type VerifiedTransaction, verifyPaystackSignature } from "./paystack.client.js";

/** A pending checkout is reused instead of creating duplicates (double clicks, back button). */
const REUSE_PENDING_MS = 30 * 60 * 1000;

export function newReference(): string {
  return `chp_${Date.now().toString(36)}_${randomBytes(9).toString("base64url")}`;
}

type Buyer = { id: string; email: string };

@Injectable()
export class PaymentsService {
  private readonly log = new Logger("Payments");

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
    private readonly paystack: PaystackClient,
    private readonly entitlements: EntitlementsService,
    private readonly audit: AuditService,
    private readonly campaigns: CampaignsService,
  ) {}

  // ── Checkout ────────────────────────────────────────────────────

  async checkoutTemplate(buyer: Buyer, templateId: string, code?: string) {
    const template = await this.prisma.template.findFirst({
      where: { ...publishedOrPrivate, id: templateId },
      select: { id: true, title: true, access: true, priceCents: true, categoryId: true, isPrivate: true },
    });
    if (!template) throw new NotFoundException("Template not found");
    if (template.isPrivate && !(await this.isInvited(buyer.id, template.id))) throw new NotFoundException("Template not found");
    if (template.access !== "PREMIUM" || template.priceCents <= 0) {
      throw new BadRequestException("This template is free — no purchase needed.");
    }
    const days = this.env.TEMPLATE_ACCESS_DAYS;
    const quote = await this.campaigns.quote(buyer.id, { kind: "template", id: template.id, categoryId: template.categoryId, priceCents: template.priceCents }, code);
    if (quote.codeError) throw new BadRequestException(quote.codeError);
    return this.startCheckout(buyer, "DIGITAL", quote, {
      templateId: template.id,
      bundleId: null,
      description: `${template.title} — ${days}-day access`,
      unitPriceCents: template.priceCents,
      accessDays: days,
    });
  }

  /** Active "use" invitation to a private template (kept local to avoid a module cycle with sharing). */
  private async isInvited(userId: string, templateId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } });
    if (!user || (process.env.AUTH_REQUIRE_EMAIL_VERIFICATION !== "false" && !user.emailVerified)) return false;
    const now = new Date();
    const share = await this.prisma.templateShare.findFirst({
      where: { templateId, email: user.email.toLowerCase(), permission: "USE", revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      select: { id: true },
    });
    return !!share;
  }

  async checkoutBundle(buyer: Buyer, bundleId: string, code?: string) {
    const bundle = await this.prisma.templateBundle.findFirst({
      where: { id: bundleId, status: "PUBLISHED" },
      select: { id: true, title: true, priceCents: true, accessDays: true, _count: { select: { items: true } } },
    });
    if (!bundle || bundle._count.items === 0) throw new NotFoundException("Bundle not found");
    const quote = await this.campaigns.quote(buyer.id, { kind: "bundle", id: bundle.id, priceCents: bundle.priceCents }, code);
    if (quote.codeError) throw new BadRequestException(quote.codeError);
    return this.startCheckout(buyer, "BUNDLE", quote, {
      templateId: null,
      bundleId: bundle.id,
      description: `${bundle.title} — ${bundle.accessDays}-day access to ${bundle._count.items} templates`,
      unitPriceCents: bundle.priceCents,
      accessDays: bundle.accessDays,
    });
  }

  /**
   * Usage package for an event poster campaign. Capacity is added only when Paystack confirms the
   * payment (fulfill), never at checkout. Promotions don't apply to usage packages.
   */
  async checkoutCampaignCapacity(buyer: Buyer, campaignId: string, packageKey: CapacityPackageKey) {
    const campaign = await this.prisma.eventCampaign.findFirst({ where: { id: campaignId, ownerId: buyer.id }, select: { id: true, name: true, environment: true, status: true } });
    if (!campaign) throw new NotFoundException("Campaign not found");
    if (campaign.environment === "SANDBOX") throw new BadRequestException("Sandbox campaigns use free test capacity — no purchase needed.");
    if (campaign.status === "ENDED") throw new BadRequestException("This campaign has ended.");
    const pkg = CAPACITY_PACKAGES[packageKey];
    const quote: Quote = { subtotalCents: pkg.priceCents, discountCents: 0, totalCents: pkg.priceCents, campaign: null, codeError: null };
    return this.startCheckout(buyer, "CAMPAIGN_CAPACITY", quote, {
      templateId: null,
      bundleId: null,
      eventCampaignId: campaign.id,
      capacityUnits: pkg.units,
      description: `${pkg.label}: ${pkg.units} posters for “${campaign.name}”`,
      unitPriceCents: pkg.priceCents,
      accessDays: 0,
    });
  }

  private async startCheckout(
    buyer: Buyer,
    kind: "DIGITAL" | "BUNDLE" | "CAMPAIGN_CAPACITY",
    quote: Quote,
    item: {
      templateId: string | null;
      bundleId: string | null;
      eventCampaignId?: string | null;
      capacityUnits?: number | null;
      description: string;
      unitPriceCents: number;
      accessDays: number;
    },
  ) {
    // Fail early (before creating records) when payments aren't configured.
    void this.paystack.secret;

    const reusable = await this.prisma.payment.findFirst({
      where: {
        status: "INITIALIZED",
        authorizationUrl: { not: null },
        amountCents: quote.totalCents,
        createdAt: { gt: new Date(Date.now() - REUSE_PENDING_MS) },
        order: {
          userId: buyer.id,
          status: "PENDING",
          campaignId: quote.campaign?.id ?? null,
          items: { some: { templateId: item.templateId, bundleId: item.bundleId, eventCampaignId: item.eventCampaignId ?? null, capacityUnits: item.capacityUnits ?? null } },
        },
      },
      orderBy: { createdAt: "desc" },
      select: { reference: true, authorizationUrl: true, orderId: true },
    });
    if (reusable?.authorizationUrl) {
      return { orderId: reusable.orderId, reference: reusable.reference, authorizationUrl: reusable.authorizationUrl };
    }

    const reference = newReference();
    const order = await this.prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          userId: buyer.id,
          kind,
          subtotalCents: quote.subtotalCents,
          discountCents: quote.discountCents,
          totalCents: quote.totalCents,
          campaignId: quote.campaign?.id ?? null,
          couponCode: quote.campaign?.code ?? null,
          items: { create: { ...item, quantity: 1, totalCents: item.unitPriceCents } },
        },
        select: { id: true, totalCents: true, currency: true },
      });
      await tx.payment.create({
        data: { orderId: created.id, reference, amountCents: created.totalCents, currency: created.currency },
      });
      return created;
    });

    try {
      const init = await this.paystack.initialize({
        email: buyer.email,
        amountCents: order.totalCents,
        currency: order.currency,
        reference,
        callbackUrl: `${this.env.APP_URL.replace(/\/$/, "")}/checkout/callback`,
        metadata: { orderId: order.id, userId: buyer.id },
      });
      await this.prisma.payment.update({
        where: { reference },
        data: { authorizationUrl: init.authorizationUrl, accessCode: init.accessCode },
      });
      return { orderId: order.id, reference, authorizationUrl: init.authorizationUrl };
    } catch (e) {
      await this.prisma.$transaction([
        this.prisma.payment.update({ where: { reference }, data: { status: "FAILED", failureReason: (e as Error).message.slice(0, 500) } }),
        this.prisma.order.update({ where: { id: order.id }, data: { status: "FAILED" } }),
      ]);
      this.log.error(`Paystack initialize failed for ${reference}: ${(e as Error).message}`);
      throw new BadGatewayException("We couldn't start the payment. Please try again.");
    }
  }

  // ── Fulfilment (shared by webhook and verify) ────────────────────

  /**
   * Applies a Paystack-verified transaction. Idempotent: replays and duplicate webhooks are no-ops.
   * Access is granted only when status, amount and currency match what we charged.
   */
  async fulfill(tx: VerifiedTransaction): Promise<{ status: "paid" | "already_paid" | "failed" | "pending"; orderId: string }> {
    return this.prisma.$transaction(
      async (db) => {
        const payment = await db.payment.findUnique({
          where: { reference: tx.reference },
          include: { order: { include: { items: { include: { bundle: { include: { items: true } } } } } } },
        });
        if (!payment) throw new NotFoundException("Unknown payment reference");
        const orderId = payment.orderId;
        if (payment.status === "SUCCESS") return { status: "already_paid" as const, orderId };

        if (tx.status !== "success") {
          if (tx.status === "failed" || tx.status === "abandoned" || tx.status === "reversed") {
            await db.payment.update({
              where: { id: payment.id },
              data: { status: tx.status === "abandoned" ? "ABANDONED" : "FAILED", failureReason: tx.gateway_response ?? tx.status, verifiedAt: new Date() },
            });
            return { status: "failed" as const, orderId };
          }
          return { status: "pending" as const, orderId };
        }

        if (tx.amount !== payment.amountCents || tx.currency.toUpperCase() !== payment.currency) {
          await db.payment.update({
            where: { id: payment.id },
            data: {
              status: "FAILED",
              failureReason: `Amount/currency mismatch: got ${tx.amount} ${tx.currency}, expected ${payment.amountCents} ${payment.currency}`,
              verifiedAt: new Date(),
            },
          });
          this.log.error(`Payment ${payment.reference} amount mismatch — not fulfilled, needs review`);
          return { status: "failed" as const, orderId };
        }

        const paidAt = tx.paid_at ? new Date(tx.paid_at) : new Date();
        await db.payment.update({
          where: { id: payment.id },
          data: {
            status: "SUCCESS",
            providerTxId: tx.id,
            channel: tx.channel ?? null,
            feesCents: tx.fees ?? null,
            paidAt,
            verifiedAt: new Date(),
          },
        });
        await db.order.update({ where: { id: orderId }, data: { status: "PAID", paidAt } });

        await this.campaigns.recordRedemption(db, payment.order);
        for (const item of payment.order.items) {
          if (item.eventCampaignId && item.capacityUnits) {
            // Usage package: one ledger entry per order item (unique), so replays can't add capacity twice.
            await db.campaignUsageEntry.create({
              data: { campaignId: item.eventCampaignId, kind: "CAPACITY_PURCHASE", units: item.capacityUnits, orderItemId: item.id, actorId: payment.order.userId },
            });
            const c = await db.eventCampaign.update({ where: { id: item.eventCampaignId }, data: { capacity: { increment: item.capacityUnits } } });
            await enqueueWebhook(db, {
              campaignId: c.id,
              type: "campaign.capacity_upgraded",
              dedupeKey: `capacity_upgraded:${item.id}`,
              data: { added: item.capacityUnits, capacity: c.capacity, used: c.usedCount, remaining: c.capacity - c.usedCount },
            });
            await enqueueCapacityEvents(db, c);
            continue;
          }
          const templateIds = item.templateId ? [item.templateId] : (item.bundle?.items.map((b) => b.templateId) ?? []);
          for (const templateId of templateIds) {
            await this.entitlements.grant(db, {
              userId: payment.order.userId,
              templateId,
              days: item.accessDays,
              paidAt,
              source: item.bundleId ? "BUNDLE" : "PURCHASE",
              orderItemId: item.id,
            });
          }
        }
        await this.audit.record(
          {
            actorId: payment.order.userId,
            action: "payment.success",
            resourceType: "order",
            resourceId: orderId,
            metadata: { reference: payment.reference, amountCents: tx.amount, channel: tx.channel ?? null },
          },
          db,
        );
        return { status: "paid" as const, orderId };
      },
      { isolationLevel: "Serializable" },
    );
  }

  // ── Webhook ─────────────────────────────────────────────────────

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    if (!rawBody) throw new BadRequestException("Missing body");
    const valid = verifyPaystackSignature(rawBody, signature, this.paystack.secret);
    const payloadHash = createHash("sha256").update(rawBody).digest("hex");
    let payload: { event?: string; data?: { reference?: string } };
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new BadRequestException("Invalid JSON");
    }

    // Log every delivery once (duplicate deliveries hit the unique hash and are ignored).
    const existing = await this.prisma.paymentEvent.findUnique({ where: { payloadHash } });
    if (existing?.processedAt) return { received: true, duplicate: true };
    const event =
      existing ??
      (await this.prisma.paymentEvent.create({
        data: {
          provider: "paystack",
          eventType: payload.event ?? "unknown",
          reference: payload.data?.reference ?? null,
          payloadHash,
          signatureValid: valid,
          payload: payload as Prisma.InputJsonValue,
        },
      }));
    if (!valid) throw new UnauthorizedException("Invalid signature");

    if (payload.event === "charge.success" && payload.data?.reference) {
      // Never trust the webhook body alone: re-verify with Paystack before granting access.
      try {
        const verified = await this.paystack.verify(payload.data.reference);
        await this.fulfill(verified);
      } catch (e) {
        await this.prisma.paymentEvent.update({ where: { id: event.id }, data: { error: (e as Error).message.slice(0, 500) } });
        if (e instanceof NotFoundException) return { received: true, ignored: "unknown reference" };
        throw e; // non-2xx → Paystack retries later
      }
    }
    await this.prisma.paymentEvent.update({ where: { id: event.id }, data: { processedAt: new Date(), error: null } });
    return { received: true };
  }

  // ── Customer-initiated verification (return from checkout) ───────

  async verifyForUser(userId: string, reference: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { reference },
      select: { status: true, order: { select: { id: true, userId: true, items: { select: { description: true, template: { select: { slug: true } }, bundle: { select: { slug: true } } } } } } },
    });
    if (!payment || payment.order.userId !== userId) throw new NotFoundException("Payment not found");

    let status: "paid" | "already_paid" | "failed" | "pending";
    if (payment.status === "SUCCESS") status = "already_paid";
    else {
      try {
        status = (await this.fulfill(await this.paystack.verify(reference))).status;
      } catch (e) {
        if (e instanceof PaystackError && e.status === 400) status = "pending";
        else throw e;
      }
    }
    return {
      status: status === "already_paid" ? "paid" : status,
      orderId: payment.order.id,
      items: payment.order.items.map((i) => ({ description: i.description, templateSlug: i.template?.slug ?? null, bundleSlug: i.bundle?.slug ?? null })),
    };
  }

  /** Staff reconciliation: re-check a payment with Paystack and apply the result. */
  async reconcile(reference: string, actorId: string) {
    const payment = await this.prisma.payment.findUnique({ where: { reference }, select: { id: true } });
    if (!payment) throw new NotFoundException("Payment not found");
    const result = await this.fulfill(await this.paystack.verify(reference));
    await this.audit.record({ actorId, action: "payment.reconcile", resourceType: "payment", resourceId: payment.id, metadata: { reference, result: result.status } });
    return result;
  }

  // ── History ─────────────────────────────────────────────────────

  async orders(userId: string) {
    const rows = await this.prisma.order.findMany({
      where: { userId, OR: [{ status: { not: "PENDING" } }, { createdAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } }] },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        kind: true,
        status: true,
        totalCents: true,
        currency: true,
        createdAt: true,
        paidAt: true,
        items: { select: { description: true } },
        payments: { orderBy: { createdAt: "desc" }, take: 1, select: { reference: true, channel: true, status: true } },
      },
    });
    return { data: rows.map(({ payments, ...o }) => ({ ...o, payment: payments[0] ?? null })) };
  }
}
