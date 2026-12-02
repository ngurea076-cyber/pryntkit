import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedRequest } from "../auth/auth.types.js";
import { published } from "../catalog/catalog.service.js";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { type CampaignRule, describeOffer, discountFor, isLive, normalizeCode, type PricedItem } from "./campaign-rules.js";

export const campaignBody = z
  .object({
    name: z.string().trim().min(3).max(100),
    description: z.string().trim().max(300).nullish(),
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{3,30}$/, "Codes use 3–30 letters, numbers, - or _")
      .transform(normalizeCode)
      .nullish(),
    type: z.enum(["PERCENT", "FIXED"]),
    value: z.number().int().positive(),
    scope: z.enum(["ALL", "TEMPLATES", "CATEGORIES", "BUNDLES"]).default("ALL"),
    templateIds: z.array(z.uuid()).max(500).default([]),
    categoryIds: z.array(z.uuid()).max(100).default([]),
    bundleIds: z.array(z.uuid()).max(100).default([]),
    minSubtotalCents: z.number().int().min(0).default(0),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date().nullish(),
    maxRedemptions: z.number().int().min(1).nullish(),
    perCustomerLimit: z.number().int().min(1).max(100).default(1),
    budgetCents: z.number().int().min(100).nullish(),
    firstPurchaseOnly: z.boolean().default(false),
    showOnSite: z.boolean().default(true),
    status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "ENDED"]).default("DRAFT"),
  })
  .refine((c) => c.type === "FIXED" || c.value <= 90, { path: ["value"], message: "Percentage discounts can be at most 90%" })
  .refine((c) => !c.endsAt || c.endsAt > c.startsAt, { path: ["endsAt"], message: "End must be after start" })
  .refine((c) => c.scope !== "TEMPLATES" || c.templateIds.length > 0, { path: ["templateIds"], message: "Choose at least one template" })
  .refine((c) => c.scope !== "CATEGORIES" || c.categoryIds.length > 0, { path: ["categoryIds"], message: "Choose at least one category" });

export const quoteBody = z
  .object({
    templateId: z.uuid().optional(),
    bundleId: z.uuid().optional(),
    code: z.string().trim().max(30).optional(),
  })
  .refine((b) => !!b.templateId !== !!b.bundleId, { message: "Quote one template or one bundle" });

export interface Quote {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  campaign: { id: string; name: string; label: string; code: string | null } | null;
  /** Set when a code was entered but can't be used. */
  codeError: string | null;
}

type Tx = Prisma.TransactionClient | PrismaClient;

@Injectable()
export class CampaignsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
  ) {}

  private get minCharge() {
    return this.env.MIN_CHARGE_CENTS;
  }

  async itemFor(input: { templateId?: string; bundleId?: string }): Promise<PricedItem & { title: string }> {
    if (input.templateId) {
      const t = await this.prisma.template.findFirst({
        where: { ...published, id: input.templateId },
        select: { id: true, title: true, categoryId: true, priceCents: true, access: true },
      });
      if (!t || t.access !== "PREMIUM") throw new NotFoundException("Template not found");
      return { kind: "template", id: t.id, categoryId: t.categoryId, priceCents: t.priceCents, title: t.title };
    }
    const b = await this.prisma.templateBundle.findFirst({ where: { id: input.bundleId!, status: "PUBLISHED" }, select: { id: true, title: true, priceCents: true } });
    if (!b) throw new NotFoundException("Bundle not found");
    return { kind: "bundle", id: b.id, priceCents: b.priceCents, title: b.title };
  }

  /** Customer-specific eligibility (limits, budget, first purchase). Returns remaining budget or an error. */
  private async eligibility(db: Tx, c: CampaignRule & { maxRedemptions: number | null; perCustomerLimit: number; budgetCents: number | null; firstPurchaseOnly: boolean }, userId: string | null) {
    const [total, mine, spent] = await Promise.all([
      db.campaignRedemption.count({ where: { campaignId: c.id } }),
      userId ? db.campaignRedemption.count({ where: { campaignId: c.id, userId } }) : Promise.resolve(0),
      c.budgetCents ? db.campaignRedemption.aggregate({ where: { campaignId: c.id }, _sum: { discountCents: true } }) : Promise.resolve(null),
    ]);
    if (c.maxRedemptions !== null && total >= c.maxRedemptions) return { error: "This offer has been fully claimed" } as const;
    if (mine >= c.perCustomerLimit) return { error: "You've already used this offer" } as const;
    if (c.firstPurchaseOnly && userId) {
      const paid = await db.order.count({ where: { userId, status: "PAID" } });
      if (paid > 0) return { error: "This offer is for first purchases only" } as const;
    }
    const remaining = c.budgetCents !== null ? c.budgetCents - (spent?._sum.discountCents ?? 0) : null;
    if (remaining !== null && remaining <= 0) return { error: "This offer has ended" } as const;
    return { remaining } as const;
  }

  /**
   * Server-side price for one item. A valid coupon code is used if given; otherwise the best
   * automatic offer. Promotions never stack.
   */
  async quote(userId: string | null, item: PricedItem, code?: string, now = new Date(), db: Tx = this.prisma): Promise<Quote> {
    const base: Quote = { subtotalCents: item.priceCents, discountCents: 0, totalCents: item.priceCents, campaign: null, codeError: null };

    if (code?.trim()) {
      const c = await db.campaign.findUnique({ where: { code: normalizeCode(code) } });
      if (!c || !isLive(c, now)) return { ...base, codeError: "That code isn't valid or has expired" };
      const elig = await this.eligibility(db, c, userId);
      if ("error" in elig) return { ...base, codeError: elig.error ?? null };
      const d = discountFor(c, item, now, { minChargeCents: this.minCharge, remainingBudgetCents: elig.remaining });
      if (d <= 0) {
        return {
          ...base,
          codeError: item.priceCents < c.minSubtotalCents ? `This code needs a minimum spend of KSh ${c.minSubtotalCents / 100}` : "This code doesn't apply to this item",
        };
      }
      return { subtotalCents: item.priceCents, discountCents: d, totalCents: item.priceCents - d, campaign: { id: c.id, name: c.name, label: describeOffer(c), code: c.code }, codeError: null };
    }

    const autos = await db.campaign.findMany({
      where: { code: null, status: "ACTIVE", startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    });
    let best: Quote = base;
    for (const c of autos) {
      const elig = await this.eligibility(db, c, userId);
      if ("error" in elig) continue;
      const d = discountFor(c, item, now, { minChargeCents: this.minCharge, remainingBudgetCents: elig.remaining });
      if (d > best.discountCents) {
        best = { subtotalCents: item.priceCents, discountCents: d, totalCents: item.priceCents - d, campaign: { id: c.id, name: c.name, label: describeOffer(c), code: null }, codeError: null };
      }
    }
    return best;
  }

  /** Public list of automatic offers shown on the site. */
  async publicOffers(now = new Date()) {
    const rows = await this.prisma.campaign.findMany({
      where: { code: null, showOnSite: true, status: "ACTIVE", startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      orderBy: { startsAt: "desc" },
      select: { id: true, name: true, description: true, type: true, value: true, scope: true, templateIds: true, categoryIds: true, bundleIds: true, endsAt: true, minSubtotalCents: true, firstPurchaseOnly: true },
    });
    return { data: rows.map((r) => ({ ...r, label: describeOffer(r) })) };
  }

  /** Records the redemption for a paid order (idempotent; called inside the fulfilment transaction). */
  async recordRedemption(tx: Prisma.TransactionClient, order: { id: string; userId: string; campaignId: string | null; discountCents: number }) {
    if (!order.campaignId || order.discountCents <= 0) return;
    await tx.campaignRedemption.upsert({
      where: { orderId: order.id },
      create: { campaignId: order.campaignId, orderId: order.id, userId: order.userId, discountCents: order.discountCents },
      update: {},
    });
  }

  // ── Admin ───────────────────────────────────────────────────────

  async adminList() {
    const rows = await this.prisma.campaign.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { redemptions: true } } },
    });
    const sums = await this.prisma.campaignRedemption.groupBy({ by: ["campaignId"], _sum: { discountCents: true } });
    const spent = new Map(sums.map((s) => [s.campaignId, s._sum.discountCents ?? 0]));
    return { data: rows.map(({ _count, ...c }) => ({ ...c, label: describeOffer(c), redemptions: _count.redemptions, discountGivenCents: spent.get(c.id) ?? 0 })) };
  }

  async create(actorId: string, input: z.infer<typeof campaignBody>, req: AuthenticatedRequest) {
    try {
      const c = await this.prisma.campaign.create({ data: input });
      await this.audit.record({ actorId, action: "campaign.create", resourceType: "campaign", resourceId: c.id, metadata: { name: c.name, code: c.code }, request: req });
      return c;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("That coupon code is already in use");
      throw e;
    }
  }

  async update(actorId: string, id: string, input: z.infer<typeof campaignBody>, req: AuthenticatedRequest) {
    const existing = await this.prisma.campaign.findUnique({ where: { id }, include: { _count: { select: { redemptions: true } } } });
    if (!existing) throw new NotFoundException("Campaign not found");
    if (existing._count.redemptions > 0 && (existing.type !== input.type || existing.value !== input.value || existing.code !== (input.code ?? null))) {
      throw new BadRequestException("This offer has been used already. Pause it and create a new one to change the discount or code.");
    }
    try {
      const c = await this.prisma.campaign.update({ where: { id }, data: input });
      await this.audit.record({ actorId, action: "campaign.update", resourceType: "campaign", resourceId: id, metadata: { status: c.status }, request: req });
      return c;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("That coupon code is already in use");
      throw e;
    }
  }
}
