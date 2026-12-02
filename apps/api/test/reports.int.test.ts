import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { BadRequestException } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { csvCell, ReportsService, resolveRange } from "../src/admin/reports/reports.controller.js";
import { resetDatabase } from "./db.js";

const url = process.env.TEST_DATABASE_URL;

describe("report helpers", () => {
  it("uses Nairobi calendar days and validates the range", () => {
    const r = resolveRange({ from: "2026-10-01", to: "2026-10-31" });
    expect(r.start.toISOString()).toBe("2026-09-30T21:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-10-31T21:00:00.000Z");
    expect(r.days).toBe(31);
    expect(() => resolveRange({ from: "2026-10-02", to: "2026-10-01" })).toThrow(BadRequestException);
    expect(() => resolveRange({ from: "2024-01-01", to: "2026-01-01" })).toThrow(/one year/);
  });

  it("neutralises spreadsheet formulas and quotes CSV values", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+254700000000")).toBe("'+254700000000");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell(null)).toBe("");
  });
});

describe.skipIf(!url)("ReportsService (database)", () => {
  let prisma: PrismaClient;
  let svc: ReportsService;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    svc = new ReportsService(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const user = await prisma.user.create({ data: { id: randomUUID(), name: "Buyer", email: "buyer@t.local", createdAt: new Date("2026-10-05T10:00:00Z") } });
    const cat = await prisma.category.create({ data: { slug: "posters", name: "Posters" } });
    const t = await prisma.template.create({
      data: {
        slug: "p", title: "Poster", description: "d", categoryId: cat.id, status: "PUBLISHED", publishedAt: new Date(), access: "PREMIUM",
        priceCents: 25_000, width: 1, height: 1, unit: "MM", sizeLabel: "A4", orientation: "PORTRAIT", previewUrl: "/p.svg", tags: [], viewCount: 40,
      },
    });
    const mkOrder = async (paidAt: Date, status: "PAID" | "FAILED", discount = 0) => {
      const o = await prisma.order.create({
        data: {
          userId: user.id, kind: "DIGITAL", status, subtotalCents: 25_000, discountCents: discount, totalCents: 25_000 - discount, paidAt: status === "PAID" ? paidAt : null, createdAt: paidAt,
          items: { create: { templateId: t.id, description: "Poster — 7-day access", unitPriceCents: 25_000, totalCents: 25_000, accessDays: 7 } },
        },
      });
      if (status === "PAID") {
        await prisma.payment.create({ data: { orderId: o.id, reference: `r-${o.id}`, status: "SUCCESS", amountCents: 25_000 - discount, channel: "mobile_money", feesCents: 375, paidAt } });
      }
    };
    // 23:30 Nairobi on 9 Oct is 20:30 UTC — must count on 9 Oct, not 10 Oct.
    await mkOrder(new Date("2026-10-09T20:30:00Z"), "PAID");
    await mkOrder(new Date("2026-10-10T08:00:00Z"), "PAID", 5_000);
    await mkOrder(new Date("2026-10-10T09:00:00Z"), "FAILED");
    await mkOrder(new Date("2026-11-15T09:00:00Z"), "PAID"); // outside range
  });

  afterAll(async () => prisma.$disconnect());

  it("summarises revenue, discounts, fees and daily series in Nairobi time", async () => {
    const r = await svc.report({ from: "2026-10-01", to: "2026-10-31" });
    expect(r.summary).toMatchObject({
      revenueCents: 45_000, grossCents: 50_000, discountCents: 5_000, feesCents: 750, netAfterFeesCents: 44_250,
      paidOrders: 2, averageOrderCents: 22_500, unpaidCheckouts: 1, newUsers: 1,
    });
    expect(r.series).toHaveLength(31);
    expect(r.series.find((d) => d.day === "2026-10-09")).toMatchObject({ revenueCents: 25_000, orders: 1 });
    expect(r.series.find((d) => d.day === "2026-10-10")).toMatchObject({ revenueCents: 20_000, orders: 1 });
    expect(r.byCategory).toEqual([{ category: "Posters", revenueCents: 45_000, units: 2 }]);
    expect(r.byChannel).toEqual([{ channel: "mobile_money", revenueCents: 45_000, orders: 2 }]);
    expect(r.templates[0]).toMatchObject({ title: "Poster", viewsAllTime: 40, purchasesInRange: 2, revenueCents: 45_000 });
  });

  it("exports CSV for daily figures and orders", async () => {
    const daily = await svc.exportCsv({ from: "2026-10-09", to: "2026-10-10", type: "daily" });
    expect(daily.split("\r\n")[1]).toBe("2026-10-09,250.00,1,0,0");
    const orders = await svc.exportCsv({ from: "2026-10-01", to: "2026-10-31", type: "orders" });
    expect(orders.split("\r\n").filter(Boolean)).toHaveLength(4); // header + 3 orders created in range
    expect(orders).toContain("buyer@t.local");
  });
});
