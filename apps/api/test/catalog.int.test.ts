import "reflect-metadata";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { NotFoundException } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listTemplatesQuery } from "../src/catalog/catalog.schemas.js";
import { CatalogService } from "../src/catalog/catalog.service.js";
import { resetDatabase } from "./db.js";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("CatalogService (database)", () => {
  let prisma: PrismaClient;
  let service: CatalogService;
  const q = (input: Record<string, unknown> = {}) => listTemplatesQuery.parse(input);

  beforeAll(async () => {
    prisma = createPrismaClient(url);
    service = new CatalogService(prisma);
    await resetDatabase(prisma);

    const posters = await prisma.category.create({ data: { slug: "posters", name: "Posters", sortOrder: 0 } });
    const cards = await prisma.category.create({ data: { slug: "cards", name: "Cards", sortOrder: 1 } });
    const hidden = await prisma.category.create({ data: { slug: "hidden", name: "Hidden", isActive: false } });

    const base = { width: 210, height: 297, unit: "MM" as const, orientation: "PORTRAIT" as const, previewUrl: "/p.svg" };
    const day = 24 * 60 * 60 * 1000;
    await prisma.template.createMany({
      data: [
        { ...base, slug: "free-poster", title: "Church Poster", description: "worship", categoryId: posters.id, status: "PUBLISHED", access: "FREE", priceCents: 0, sizeLabel: "A4", tags: ["church"], publishedAt: new Date(Date.now() - 3 * day), isFeatured: true, featuredRank: 2 },
        { ...base, slug: "paid-poster", title: "Concert Poster", description: "music", categoryId: posters.id, status: "PUBLISHED", access: "PREMIUM", priceCents: 25_000, sizeLabel: "A3", tags: ["music"], publishedAt: new Date(Date.now() - 1 * day), isFeatured: true, featuredRank: 1 },
        { ...base, slug: "card", title: "Business Card", description: "corporate", categoryId: cards.id, status: "PUBLISHED", access: "PREMIUM", priceCents: 15_000, sizeLabel: "Business card", orientation: "LANDSCAPE", tags: ["business"], publishedAt: new Date(Date.now() - 2 * day) },
        { ...base, slug: "draft", title: "Draft Poster", description: "x", categoryId: posters.id, status: "DRAFT", access: "FREE", priceCents: 0, sizeLabel: "A4", tags: [] },
        { ...base, slug: "archived", title: "Old Poster", description: "x", categoryId: posters.id, status: "ARCHIVED", access: "FREE", priceCents: 0, sizeLabel: "A4", tags: [], publishedAt: new Date() },
        { ...base, slug: "in-hidden-category", title: "Hidden Poster", description: "x", categoryId: hidden.id, status: "PUBLISHED", access: "FREE", priceCents: 0, sizeLabel: "A4", tags: [], publishedAt: new Date() },
      ],
    });
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await prisma.$disconnect();
  });

  it("only lists published templates in active categories, featured first", async () => {
    const res = await service.list(q());
    expect(res.data.map((t) => t.slug)).toEqual(["paid-poster", "free-poster", "card"]);
    expect(res.pagination.total).toBe(3);
  });

  it("filters by category, access, orientation, size, price and search", async () => {
    expect((await service.list(q({ category: "cards" }))).data.map((t) => t.slug)).toEqual(["card"]);
    expect((await service.list(q({ access: "free" }))).data.map((t) => t.slug)).toEqual(["free-poster"]);
    expect((await service.list(q({ orientation: "landscape" }))).data.map((t) => t.slug)).toEqual(["card"]);
    expect((await service.list(q({ size: "A3" }))).data.map((t) => t.slug)).toEqual(["paid-poster"]);
    expect((await service.list(q({ minPrice: "100", maxPrice: "200" }))).data.map((t) => t.slug)).toEqual(["card"]);
    expect((await service.list(q({ q: "church" }))).data.map((t) => t.slug)).toEqual(["free-poster"]);
    expect((await service.list(q({ q: "posters" }))).pagination.total).toBe(2);
  });

  it("sorts by newest and price", async () => {
    expect((await service.list(q({ sort: "newest" }))).data.map((t) => t.slug)).toEqual(["paid-poster", "card", "free-poster"]);
    expect((await service.list(q({ sort: "price_asc" }))).data.map((t) => t.priceCents)).toEqual([0, 15_000, 25_000]);
  });

  it("returns size facets that ignore the current size filter", async () => {
    const res = await service.list(q({ category: "posters", size: "A3" }));
    expect(res.facets.sizes).toEqual([
      { value: "A3", count: 1 },
      { value: "A4", count: 1 },
    ]);
  });

  it("returns public card fields with numeric dimensions", async () => {
    const [card] = (await service.list(q({ category: "cards" }))).data;
    expect(card).toMatchObject({
      access: "premium",
      priceCents: 15_000,
      orientation: "landscape",
      dimensions: { width: 210, height: 297, unit: "mm" },
      category: { slug: "cards", name: "Cards" },
    });
  });

  it("serves details with related templates and hides drafts", async () => {
    const detail = await service.detail("free-poster");
    expect(detail.related.map((t) => t.slug)).toEqual(["paid-poster"]);
    await expect(service.detail("draft")).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.detail("in-hidden-category")).rejects.toBeInstanceOf(NotFoundException);
  });

  it("lists categories with published counts, featured templates and suggestions", async () => {
    const cats = await service.categories();
    expect(cats.map((c) => [c.slug, c.templateCount])).toEqual([
      ["posters", 2],
      ["cards", 1],
    ]);
    expect((await service.featured(8)).data.map((t) => t.slug)).toEqual(["paid-poster", "free-poster"]);
    expect((await service.suggestions("poster")).data.map((s) => s.slug)).toEqual(["paid-poster", "free-poster"]);
  });
});
