import "reflect-metadata";
import { createHmac, randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { ForbiddenException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuditService } from "../src/audit/audit.service.js";
import type { Env } from "../src/config/env.js";
import { DesignsService } from "../src/designs/designs.service.js";
import { EntitlementsService, nextWindow } from "../src/payments/entitlements.service.js";
import { CampaignsService } from "../src/marketing/campaigns.service.js";
import { PaymentsService } from "../src/payments/payments.service.js";
import { PaystackClient, verifyPaystackSignature } from "../src/payments/paystack.client.js";
import { resetDatabase } from "./db.js";
import { testServices } from "./helpers.js";

const url = process.env.TEST_DATABASE_URL;
const SECRET = "sk_test_unit_secret";
const DAY = 24 * 60 * 60 * 1000;

describe("payment helpers", () => {
  it("verifies Paystack HMAC-SHA512 signatures in constant time", () => {
    const body = Buffer.from(JSON.stringify({ event: "charge.success" }));
    const sig = createHmac("sha512", SECRET).update(body).digest("hex");
    expect(verifyPaystackSignature(body, sig, SECRET)).toBe(true);
    expect(verifyPaystackSignature(body, sig, "other")).toBe(false);
    expect(verifyPaystackSignature(Buffer.from("tampered"), sig, SECRET)).toBe(false);
    expect(verifyPaystackSignature(body, undefined, SECRET)).toBe(false);
    expect(verifyPaystackSignature(body, "abc", SECRET)).toBe(false);
  });

  it("extends access from the later of current expiry or payment time", () => {
    const paid = new Date("2026-11-01T10:00:00Z");
    expect(nextWindow(null, paid, 7)).toEqual({ startsAt: paid, expiresAt: new Date("2026-11-08T10:00:00Z") });
    const activeUntil = new Date("2026-11-05T00:00:00Z");
    expect(nextWindow(activeUntil, paid, 7)).toEqual({ startsAt: activeUntil, expiresAt: new Date("2026-11-12T00:00:00Z") });
    const expired = new Date("2026-10-20T00:00:00Z");
    expect(nextWindow(expired, paid, 7).startsAt).toEqual(paid);
  });
});

/** Fake Paystack: records initialize calls and serves configurable verify results. */
function fakePaystack(client: PaystackClient) {
  const state = {
    initCalls: [] as { amount: number; reference: string; currency: string; email: string }[],
    verify: new Map<string, { status: string; amount: number; currency: string }>(),
  };
  client.fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const u = String(input);
    if (u.endsWith("/transaction/initialize")) {
      const b = JSON.parse(String(init?.body));
      state.initCalls.push(b);
      return Response.json({
        status: true,
        message: "ok",
        data: { authorization_url: `https://checkout.paystack.test/${b.reference}`, access_code: "ac_1", reference: b.reference },
      });
    }
    const ref = decodeURIComponent(u.split("/transaction/verify/")[1] ?? "");
    const v = state.verify.get(ref);
    if (!v) return Response.json({ status: false, message: "Transaction reference not found" }, { status: 400 });
    return Response.json({
      status: true,
      message: "ok",
      data: { id: 900000 + state.verify.size, reference: ref, channel: "mobile_money", fees: 300, paid_at: new Date().toISOString(), ...v },
    });
  }) as typeof fetch;
  return state;
}

describe.skipIf(!url)("Payments & entitlements (database)", () => {
  let prisma: PrismaClient;
  let payments: PaymentsService;
  let entitlements: EntitlementsService;
  let designs: DesignsService;
  let paystack: ReturnType<typeof fakePaystack>;
  let alice: { id: string; email: string };
  let bob: { id: string; email: string };
  let premiumId: string;
  let premium2Id: string;

  const env = {
    APP_URL: "http://localhost:3000",
    PAYSTACK_SECRET_KEY: SECRET,
    PAYSTACK_BASE_URL: "https://api.paystack.test",
    TEMPLATE_ACCESS_DAYS: 7,
    MIN_CHARGE_CENTS: 1000,
  } as Env;

  const webhook = (payload: object, secret = SECRET) => {
    const raw = Buffer.from(JSON.stringify(payload));
    return payments.handleWebhook(raw, createHmac("sha512", secret).update(raw).digest("hex"));
  };

  beforeAll(() => {
    prisma = createPrismaClient(url);
    const client = new PaystackClient(env);
    paystack = fakePaystack(client);
    entitlements = new EntitlementsService(prisma);
    const audit = new AuditService(prisma);
    payments = new PaymentsService(prisma, env, client, entitlements, audit, new CampaignsService(prisma, env, audit));
    const t = testServices(prisma);
    designs = new DesignsService(prisma, entitlements, t.uploads, t.assets, t.shares);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    paystack.initCalls.length = 0;
    paystack.verify.clear();
    const mk = async (name: string) => {
      const u = await prisma.user.create({ data: { id: randomUUID(), name, email: `${name.toLowerCase()}-${randomUUID().slice(0, 6)}@t.local`, emailVerified: true } });
      return { id: u.id, email: u.email };
    };
    alice = await mk("Alice");
    bob = await mk("Bob");
    const cat = await prisma.category.create({ data: { slug: "c", name: "C" } });
    const doc = {
      schemaVersion: 1,
      canvas: { width: 600, height: 848 },
      physical: { width: 210, height: 297, unit: "mm" },
      bleed: 3,
      pages: [{ id: "p", background: "#ffffff", elements: [{ id: "t", type: "text", x: 0, y: 0, width: 500, height: 60, text: "Hi", fontFamily: "sans", fontSize: 40, color: "#000000" }] }],
    };
    const fields = [{ key: "t", label: "T", type: "text", targets: [{ elementId: "t", property: "text" }], default: "Hi" }];
    const mkT = async (slug: string, price: number) => {
      const t = await prisma.template.create({
        data: {
          slug, title: slug, description: "d", categoryId: cat.id, status: "PUBLISHED", publishedAt: new Date(),
          access: "PREMIUM", priceCents: price, width: 210, height: 297, unit: "MM", sizeLabel: "A4", orientation: "PORTRAIT", previewUrl: "/p.svg", tags: [],
        },
      });
      const v = await prisma.templateVersion.create({ data: { templateId: t.id, version: 1, document: doc, fields, contentHash: slug } });
      await prisma.template.update({ where: { id: t.id }, data: { currentVersionId: v.id } });
      return t.id;
    };
    premiumId = await mkT("premium-a", 25_000);
    premium2Id = await mkT("premium-b", 15_000);
  });

  afterAll(async () => prisma.$disconnect());

  async function pay(buyer = alice, templateId = premiumId) {
    const checkout = await payments.checkoutTemplate(buyer, templateId);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { reference: checkout.reference } });
    paystack.verify.set(checkout.reference, { status: "success", amount: payment.amountCents, currency: "KES" });
    await webhook({ event: "charge.success", data: { reference: checkout.reference } });
    return checkout;
  }

  it("charges the database price in KES cents and reuses a pending checkout", async () => {
    const a = await payments.checkoutTemplate(alice, premiumId);
    expect(paystack.initCalls).toEqual([expect.objectContaining({ amount: 25_000, currency: "KES", email: alice.email, reference: a.reference })]);
    expect(a.authorizationUrl).toContain(a.reference);
    const again = await payments.checkoutTemplate(alice, premiumId);
    expect(again.reference).toBe(a.reference);
    expect(paystack.initCalls).toHaveLength(1);
  });

  it("does not grant access before a verified payment", async () => {
    await payments.checkoutTemplate(alice, premiumId);
    expect((await entitlements.access(alice.id, premiumId)).active).toBe(false);
    await expect(designs.create(alice.id, premiumId)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("rejects webhooks with a bad signature and logs them", async () => {
    const c = await payments.checkoutTemplate(alice, premiumId);
    paystack.verify.set(c.reference, { status: "success", amount: 25_000, currency: "KES" });
    await expect(webhook({ event: "charge.success", data: { reference: c.reference } }, "wrong")).rejects.toBeInstanceOf(UnauthorizedException);
    expect((await entitlements.access(alice.id, premiumId)).active).toBe(false);
    expect(await prisma.paymentEvent.findFirst()).toMatchObject({ signatureValid: false, processedAt: null });
  });

  it("adds campaign capacity only after Paystack confirms the usage package, once", async () => {
    const version = await prisma.templateVersion.findFirstOrThrow({ where: { templateId: premiumId } });
    const campaign = await prisma.eventCampaign.create({
      data: { ownerId: alice.id, templateId: premiumId, templateVersionId: version.id, name: "Gala", slug: `gala-${randomUUID().slice(0, 6)}`, status: "ACTIVE" },
    });
    await expect(payments.checkoutCampaignCapacity(bob, campaign.id, "starter")).rejects.toBeInstanceOf(NotFoundException);
    const c = await payments.checkoutCampaignCapacity(alice, campaign.id, "starter");
    expect(paystack.initCalls.at(-1)).toMatchObject({ amount: 150_000, currency: "KES" });
    expect((await prisma.eventCampaign.findUniqueOrThrow({ where: { id: campaign.id } })).capacity).toBe(0);

    paystack.verify.set(c.reference, { status: "success", amount: 150_000, currency: "KES" });
    await webhook({ event: "charge.success", data: { reference: c.reference } });
    await webhook({ event: "charge.success", data: { reference: c.reference }, duplicate: true });
    await payments.verifyForUser(alice.id, c.reference);
    expect((await prisma.eventCampaign.findUniqueOrThrow({ where: { id: campaign.id } })).capacity).toBe(100);
    expect(await prisma.campaignUsageEntry.count({ where: { campaignId: campaign.id, kind: "CAPACITY_PURCHASE" } })).toBe(1);
    expect(await prisma.entitlement.count({ where: { userId: alice.id } })).toBe(0);
  });

  it("grants 7 days on a verified payment, once, even with duplicate webhooks", async () => {
    const c = await pay();
    await webhook({ event: "charge.success", data: { reference: c.reference } });
    const order = await prisma.order.findUniqueOrThrow({ where: { id: c.orderId }, include: { payments: true } });
    expect(order.status).toBe("PAID");
    expect(order.payments[0]).toMatchObject({ status: "SUCCESS", channel: "mobile_money", feesCents: 300 });
    const grants = await prisma.entitlement.findMany({ where: { userId: alice.id } });
    expect(grants).toHaveLength(1);
    expect(grants[0]!.expiresAt.getTime() - grants[0]!.startsAt.getTime()).toBe(7 * DAY);

    // Premium editing now works.
    const { id } = await designs.create(alice.id, premiumId);
    expect((await designs.get(alice.id, id)).access).toMatchObject({ canEdit: true, canDownload: true });
  });

  it("never fulfils when the paid amount or currency differs", async () => {
    const c = await payments.checkoutTemplate(alice, premiumId);
    paystack.verify.set(c.reference, { status: "success", amount: 100, currency: "KES" });
    await webhook({ event: "charge.success", data: { reference: c.reference } });
    expect((await entitlements.access(alice.id, premiumId)).active).toBe(false);
    expect(await prisma.payment.findUniqueOrThrow({ where: { reference: c.reference } })).toMatchObject({ status: "FAILED" });
  });

  it("extends access when repurchased while active", async () => {
    await pay();
    const first = await prisma.entitlement.findFirstOrThrow({ where: { userId: alice.id } });
    await prisma.order.updateMany({ data: { status: "PAID" } }); // ensure first checkout isn't reused
    await pay();
    const grants = await prisma.entitlement.findMany({ where: { userId: alice.id }, orderBy: { startsAt: "asc" } });
    expect(grants).toHaveLength(2);
    expect(grants[1]!.startsAt).toEqual(first.expiresAt);
    expect(grants[1]!.expiresAt.getTime()).toBe(first.expiresAt.getTime() + 7 * DAY);
  });

  it("locks editing and downloads after expiry but keeps the design", async () => {
    await pay();
    const { id } = await designs.create(alice.id, premiumId);
    await prisma.entitlement.updateMany({
      where: { userId: alice.id },
      data: { startsAt: new Date(Date.now() - 10 * DAY), expiresAt: new Date(Date.now() - 3 * DAY) },
    });
    const d = await designs.get(alice.id, id);
    expect(d.access).toMatchObject({ canEdit: false, canDownload: false, reason: "ACCESS_EXPIRED" });
    await expect(designs.update(alice.id, id, { revision: 1, values: { t: "x" } })).rejects.toBeInstanceOf(ForbiddenException);

    // Repurchase restores access.
    await pay();
    expect((await designs.get(alice.id, id)).access.canEdit).toBe(true);
  });

  it("bundle purchases grant every template in the bundle", async () => {
    const bundle = await prisma.templateBundle.create({
      data: {
        slug: "pack", title: "Pack", description: "Two templates", priceCents: 30_000, accessDays: 14, status: "PUBLISHED",
        items: { create: [{ templateId: premiumId, position: 0 }, { templateId: premium2Id, position: 1 }] },
      },
    });
    const c = await payments.checkoutBundle(alice, bundle.id);
    expect(paystack.initCalls.at(-1)).toMatchObject({ amount: 30_000 });
    paystack.verify.set(c.reference, { status: "success", amount: 30_000, currency: "KES" });
    await webhook({ event: "charge.success", data: { reference: c.reference } });
    const grants = await prisma.entitlement.findMany({ where: { userId: alice.id } });
    expect(grants.map((g) => g.templateId).sort()).toEqual([premiumId, premium2Id].sort());
    expect(grants.every((g) => g.source === "BUNDLE" && g.expiresAt.getTime() - g.startsAt.getTime() === 14 * DAY)).toBe(true);
  });

  it("customer verification is limited to the buyer and reports pending payments", async () => {
    const c = await payments.checkoutTemplate(alice, premiumId);
    await expect(payments.verifyForUser(bob.id, c.reference)).rejects.toBeInstanceOf(NotFoundException);
    expect((await payments.verifyForUser(alice.id, c.reference)).status).toBe("pending");
    paystack.verify.set(c.reference, { status: "success", amount: 25_000, currency: "KES" });
    expect((await payments.verifyForUser(alice.id, c.reference)).status).toBe("paid");
    expect((await entitlements.access(alice.id, premiumId)).active).toBe(true);
    expect((await payments.orders(alice.id)).data[0]).toMatchObject({ status: "PAID", totalCents: 25_000 });
  });
});
