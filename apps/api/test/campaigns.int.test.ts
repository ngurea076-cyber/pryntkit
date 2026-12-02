import "reflect-metadata";
import { createHmac, randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { BadRequestException } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuditService } from "../src/audit/audit.service.js";
import type { Env } from "../src/config/env.js";
import { type CampaignRule, discountFor } from "../src/marketing/campaign-rules.js";
import { CampaignsService } from "../src/marketing/campaigns.service.js";
import { EntitlementsService } from "../src/payments/entitlements.service.js";
import { PaymentsService } from "../src/payments/payments.service.js";
import { PaystackClient } from "../src/payments/paystack.client.js";
import { resetDatabase } from "./db.js";

const url = process.env.TEST_DATABASE_URL;
const now = new Date("2026-11-01T12:00:00Z");
const base: CampaignRule = {
  id: "c", code: null, type: "PERCENT", value: 20, scope: "ALL", templateIds: [], categoryIds: [], bundleIds: [],
  minSubtotalCents: 0, startsAt: new Date("2026-10-01"), endsAt: null, status: "ACTIVE",
};
const item = { kind: "template" as const, id: "t1", categoryId: "cat", priceCents: 25_000 };

describe("discount rules", () => {
  it("applies percentage and fixed discounts", () => {
    expect(discountFor(base, item, now, { minChargeCents: 1000 })).toBe(5_000);
    expect(discountFor({ ...base, type: "FIXED", value: 7_500 }, item, now, { minChargeCents: 1000 })).toBe(7_500);
  });

  it("never reduces the price below the minimum charge or below zero", () => {
    expect(discountFor({ ...base, type: "FIXED", value: 1_000_000 }, item, now, { minChargeCents: 1000 })).toBe(24_000);
    expect(discountFor({ ...base, value: 90 }, { ...item, priceCents: 500 }, now, { minChargeCents: 1000 })).toBe(0);
  });

  it("respects dates, status, scope, minimum spend and budget", () => {
    const o = { minChargeCents: 1000 };
    expect(discountFor({ ...base, startsAt: new Date("2026-12-01") }, item, now, o)).toBe(0);
    expect(discountFor({ ...base, endsAt: new Date("2026-10-31") }, item, now, o)).toBe(0);
    expect(discountFor({ ...base, status: "PAUSED" }, item, now, o)).toBe(0);
    expect(discountFor({ ...base, scope: "TEMPLATES", templateIds: ["other"] }, item, now, o)).toBe(0);
    expect(discountFor({ ...base, scope: "CATEGORIES", categoryIds: ["cat"] }, item, now, o)).toBe(5_000);
    expect(discountFor({ ...base, scope: "BUNDLES" }, item, now, o)).toBe(0);
    expect(discountFor({ ...base, minSubtotalCents: 30_000 }, item, now, o)).toBe(0);
    expect(discountFor(base, item, now, { ...o, remainingBudgetCents: 1_200 })).toBe(1_200);
  });
});

describe.skipIf(!url)("Promotions at checkout (database)", () => {
  let prisma: PrismaClient;
  let campaigns: CampaignsService;
  let payments: PaymentsService;
  let verify: Map<string, number>;
  let alice: { id: string; email: string };
  let bob: { id: string; email: string };
  let templateId: string;
  const SECRET = "sk_test_x";
  const env = { APP_URL: "http://localhost:3000", PAYSTACK_SECRET_KEY: SECRET, PAYSTACK_BASE_URL: "https://api.paystack.test", TEMPLATE_ACCESS_DAYS: 7, MIN_CHARGE_CENTS: 1000 } as Env;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    const audit = new AuditService(prisma);
    campaigns = new CampaignsService(prisma, env, audit);
    const client = new PaystackClient(env);
    verify = new Map();
    client.fetchImpl = (async (input: string | URL, init?: RequestInit) => {
      const u = String(input);
      if (u.endsWith("/transaction/initialize")) {
        const b = JSON.parse(String(init?.body));
        return Response.json({ status: true, message: "ok", data: { authorization_url: `https://checkout.paystack.test/${b.reference}`, access_code: "a", reference: b.reference } });
      }
      const ref = decodeURIComponent(u.split("/transaction/verify/")[1]!);
      return Response.json({ status: true, message: "ok", data: { id: 1, reference: ref, status: "success", amount: verify.get(ref), currency: "KES" } });
    }) as typeof fetch;
    payments = new PaymentsService(prisma, env, client, new EntitlementsService(prisma), audit, campaigns);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const mk = async (n: string) => {
      const u = await prisma.user.create({ data: { id: randomUUID(), name: n, email: `${n}-${randomUUID().slice(0, 5)}@t.local` } });
      return { id: u.id, email: u.email };
    };
    alice = await mk("alice");
    bob = await mk("bob");
    const cat = await prisma.category.create({ data: { slug: "c", name: "C" } });
    templateId = (
      await prisma.template.create({
        data: {
          slug: "p", title: "Premium", description: "d", categoryId: cat.id, status: "PUBLISHED", publishedAt: new Date(), access: "PREMIUM",
          priceCents: 25_000, width: 210, height: 297, unit: "MM", sizeLabel: "A4", orientation: "PORTRAIT", previewUrl: "/p.svg", tags: [],
        },
      })
    ).id;
  });

  afterAll(async () => prisma.$disconnect());

  async function payFor(checkout: { reference: string }) {
    const p = await prisma.payment.findUniqueOrThrow({ where: { reference: checkout.reference } });
    verify.set(checkout.reference, p.amountCents);
    const raw = Buffer.from(JSON.stringify({ event: "charge.success", data: { reference: checkout.reference } }));
    await payments.handleWebhook(raw, createHmac("sha512", SECRET).update(raw).digest("hex"));
  }

  it("charges the discounted total for a valid coupon and records one redemption on payment", async () => {
    await prisma.campaign.create({ data: { name: "Launch", code: "KARIBU20", type: "PERCENT", value: 20, startsAt: new Date(Date.now() - 1000), status: "ACTIVE" } });
    const c = await payments.checkoutTemplate(alice, templateId, "karibu20");
    const order = await prisma.order.findUniqueOrThrow({ where: { id: c.orderId } });
    expect(order).toMatchObject({ subtotalCents: 25_000, discountCents: 5_000, totalCents: 20_000, couponCode: "KARIBU20" });
    expect(await prisma.campaignRedemption.count()).toBe(0); // not before payment
    await payFor(c);
    await payFor(c);
    expect(await prisma.campaignRedemption.findMany()).toEqual([expect.objectContaining({ orderId: c.orderId, discountCents: 5_000 })]);

    // Per-customer limit (default 1) — Alice can't use it again; Bob can.
    await expect(payments.checkoutTemplate(alice, templateId, "KARIBU20")).rejects.toThrow(/already used/);
    expect((await campaigns.quote(bob.id, { kind: "template", id: templateId, categoryId: "", priceCents: 25_000 }, "KARIBU20")).discountCents).toBe(5_000);
  });

  it("rejects unknown, paused and expired codes", async () => {
    await prisma.campaign.create({ data: { name: "Old", code: "OLD", type: "FIXED", value: 1000, startsAt: new Date("2025-01-01"), endsAt: new Date("2025-02-01"), status: "ACTIVE" } });
    await prisma.campaign.create({ data: { name: "Paused", code: "PAUSED", type: "FIXED", value: 1000, startsAt: new Date("2025-01-01"), status: "PAUSED" } });
    for (const code of ["NOPE", "OLD", "PAUSED"]) {
      await expect(payments.checkoutTemplate(alice, templateId, code)).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it("applies the best automatic offer, honours first-purchase-only and the total limit", async () => {
    await prisma.campaign.create({ data: { name: "Small", type: "FIXED", value: 2_000, startsAt: new Date(Date.now() - 1000), status: "ACTIVE" } });
    await prisma.campaign.create({ data: { name: "Welcome", type: "PERCENT", value: 30, startsAt: new Date(Date.now() - 1000), status: "ACTIVE", firstPurchaseOnly: true, maxRedemptions: 1 } });
    const first = await payments.checkoutTemplate(alice, templateId);
    expect(await prisma.order.findUniqueOrThrow({ where: { id: first.orderId } })).toMatchObject({ discountCents: 7_500, totalCents: 17_500 });
    await payFor(first);
    // Alice is no longer a first-time buyer; Welcome is also fully claimed → falls back to the smaller offer.
    const q = await campaigns.quote(bob.id, { kind: "template", id: templateId, categoryId: "", priceCents: 25_000 });
    expect(q).toMatchObject({ discountCents: 2_000, campaign: expect.objectContaining({ name: "Small" }) });
  });
});
