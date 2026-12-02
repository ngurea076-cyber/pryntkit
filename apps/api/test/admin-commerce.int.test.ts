import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { BadRequestException } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AdminCommerceService, ordersQuery } from "../src/admin/commerce/admin-commerce.controller.js";
import { AuditService } from "../src/audit/audit.service.js";
import type { AuthenticatedRequest } from "../src/auth/auth.types.js";
import { resetDatabase } from "./db.js";

const url = process.env.TEST_DATABASE_URL;
const req = { ip: "127.0.0.1", headers: {} } as unknown as AuthenticatedRequest;

describe.skipIf(!url)("Admin catalog & orders (database)", () => {
  let prisma: PrismaClient;
  let svc: AdminCommerceService;
  let admin: string;
  let templateId: string;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    svc = new AdminCommerceService(prisma, new AuditService(prisma));
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = (await prisma.user.create({ data: { id: randomUUID(), name: "Admin", email: "admin@t.local", role: "super_admin" } })).id;
    const cat = await prisma.category.create({ data: { slug: "c", name: "C" } });
    templateId = (
      await prisma.template.create({
        data: {
          slug: "draft", title: "Draft", description: "A draft template", categoryId: cat.id, status: "DRAFT", access: "FREE", priceCents: 0,
          width: 210, height: 297, unit: "MM", sizeLabel: "A4", orientation: "PORTRAIT", previewUrl: "/p.svg", tags: [],
        },
      })
    ).id;
  });

  afterAll(async () => prisma.$disconnect());

  it("enforces pricing rules and audits price changes", async () => {
    await expect(svc.updateTemplate(admin, templateId, { access: "PREMIUM" }, req)).rejects.toBeInstanceOf(BadRequestException);
    expect(await svc.updateTemplate(admin, templateId, { access: "PREMIUM", priceCents: 30_000 }, req)).toMatchObject({ access: "PREMIUM", priceCents: 30_000 });
    expect(await svc.updateTemplate(admin, templateId, { access: "FREE", priceCents: 99_900 }, req)).toMatchObject({ access: "FREE", priceCents: 0 });
    const log = await prisma.auditLog.findMany({ where: { resourceId: templateId }, orderBy: { createdAt: "asc" } });
    expect(log[0]!.metadata).toMatchObject({ priceBefore: 0, priceAfter: 30_000 });
  });

  it("refuses to publish a template without an editable design", async () => {
    await expect(svc.updateTemplate(admin, templateId, { status: "PUBLISHED" }, req)).rejects.toThrow(/no editable design/);
  });

  it("lists orders with search by customer email", async () => {
    const buyer = await prisma.user.create({ data: { id: randomUUID(), name: "Buyer", email: "buyer@t.local" } });
    await prisma.order.create({ data: { userId: buyer.id, kind: "DIGITAL", status: "PAID", subtotalCents: 100, totalCents: 100, paidAt: new Date(), items: { create: { templateId, description: "Draft — 7-day access", unitPriceCents: 100, totalCents: 100, accessDays: 7 } } } });
    expect((await svc.orders(ordersQuery.parse({ q: "buyer@" }))).pagination.total).toBe(1);
    expect((await svc.orders(ordersQuery.parse({ status: "FAILED" }))).pagination.total).toBe(0);
    expect((await svc.overview()).revenue30dCents).toBe(100);
  });

  it("renames a template's URL, keeps the old one as a redirect and can take it back", async () => {
    const { redirectedSlug, slugify } = await import("../src/catalog/slugs.js");
    expect(slugify("Café Drinks Menu — Gold & Silver")).toBe("cafe-drinks-menu-gold-and-silver");

    await prisma.template.update({ where: { id: templateId }, data: { previewUrl: "/api/v1/templates/draft/preview.svg?v=2" } });
    expect(await svc.updateTemplate(admin, templateId, { slug: "gala-night-poster" }, req)).toMatchObject({ slug: "gala-night-poster" });
    const t = await prisma.template.findUniqueOrThrow({ where: { id: templateId } });
    expect(t.previewUrl).toBe("/api/v1/templates/gala-night-poster/preview.svg?v=2");
    expect(await redirectedSlug(prisma, "draft")).toBe("gala-night-poster");

    // Another template can't claim the live URL or the old one.
    const other = await prisma.template.create({ data: { ...t, id: undefined, slug: "other", title: "Other", currentVersionId: null } as never });
    await expect(svc.updateTemplate(admin, other.id, { slug: "gala-night-poster" }, req)).rejects.toThrow(/already uses/);
    await expect(svc.updateTemplate(admin, other.id, { slug: "draft" }, req)).rejects.toThrow(/already uses/);

    // Renaming back reclaims the old URL; the newer one becomes the redirect.
    await svc.updateTemplate(admin, templateId, { slug: "draft" }, req);
    expect(await redirectedSlug(prisma, "draft")).toBeNull();
    expect(await redirectedSlug(prisma, "gala-night-poster")).toBe("draft");
    const log = await prisma.auditLog.findFirst({ where: { resourceId: templateId }, orderBy: { createdAt: "desc" } });
    expect(log!.metadata).toMatchObject({ slugBefore: "gala-night-poster", slugAfter: "draft" });
  });
});
