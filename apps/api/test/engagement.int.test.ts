import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { ConflictException, HttpException, NotFoundException } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ContactService, contactBody } from "../src/contact/contact.controller.js";
import { EngagementService } from "../src/engagement/engagement.service.js";
import { resetDatabase } from "./db.js";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Engagement & contact (database)", () => {
  let prisma: PrismaClient;
  let svc: EngagementService;
  let alice: string;
  let bob: string;
  let t1: string;
  let t2: string;
  let draft: string;

  beforeAll(async () => {
    prisma = createPrismaClient(url);
    svc = new EngagementService(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);

    const mk = (name: string) =>
      prisma.user.create({ data: { id: randomUUID(), name, email: `${randomUUID()}@t.local`, emailVerified: true } });
    alice = (await mk("Alice")).id;
    bob = (await mk("Bob")).id;
    const cat = await prisma.category.create({ data: { slug: "c", name: "C" } });
    const base = {
      categoryId: cat.id, description: "d", width: 1, height: 1, unit: "MM" as const, sizeLabel: "A4",
      orientation: "PORTRAIT" as const, previewUrl: "/p.svg", access: "FREE" as const, priceCents: 0, tags: [],
    };
    t1 = (await prisma.template.create({ data: { ...base, slug: "t1", title: "T1", status: "PUBLISHED", publishedAt: new Date() } })).id;
    t2 = (await prisma.template.create({ data: { ...base, slug: "t2", title: "T2", status: "PUBLISHED", publishedAt: new Date() } })).id;
    draft = (await prisma.template.create({ data: { ...base, slug: "d", title: "D", status: "DRAFT" } })).id;
  });

  afterAll(async () => prisma.$disconnect());

  it("favorites are idempotent, per-user, and reject unpublished templates", async () => {
    await svc.addFavorite(alice, t1);
    await svc.addFavorite(alice, t1);
    expect((await svc.favoriteIds(alice)).data).toEqual([t1]);
    expect((await svc.favoriteIds(bob)).data).toEqual([]);
    await expect(svc.addFavorite(alice, draft)).rejects.toBeInstanceOf(NotFoundException);
    await svc.removeFavorite(alice, t1);
    expect((await svc.favorites(alice)).data).toEqual([]);
  });

  it("recently viewed keeps one row per template, orders by last view and counts views", async () => {
    await svc.recordView(alice, t1);
    await svc.recordView(alice, t2);
    await svc.recordView(alice, t1);
    const { data } = await svc.recentlyViewed(alice);
    expect(data.map((d) => [d.slug, d.viewCount])).toEqual([
      ["t1", 2],
      ["t2", 1],
    ]);
    expect(await prisma.recentlyViewedTemplate.count()).toBe(2);
    expect((await prisma.template.findUniqueOrThrow({ where: { id: t1 } })).viewCount).toBe(2);
  });

  it("disabling history deletes it and stops recording", async () => {
    await svc.recordView(alice, t1);
    await svc.updatePreferences(alice, { recentlyViewedEnabled: false });
    expect((await svc.recentlyViewed(alice)).data).toEqual([]);
    expect(await svc.recordView(alice, t2)).toEqual({ recorded: false });
    expect(await prisma.recentlyViewedTemplate.count({ where: { userId: alice } })).toBe(0);
  });

  it("supports removing one item and clearing history", async () => {
    await svc.recordView(alice, t1);
    await svc.recordView(alice, t2);
    await svc.removeRecentlyViewed(alice, t1);
    expect((await svc.recentlyViewed(alice)).data.map((d) => d.slug)).toEqual(["t2"]);
    await svc.clearRecentlyViewed(alice);
    expect((await svc.recentlyViewed(alice)).data).toEqual([]);
  });

  it("collections enforce ownership and unique names", async () => {
    const c = await svc.createCollection(alice, { name: "Wedding" });
    await expect(svc.createCollection(alice, { name: "Wedding" })).rejects.toBeInstanceOf(ConflictException);
    await svc.addToCollection(alice, c.id, t1);
    await svc.addToCollection(alice, c.id, t1);
    expect((await svc.collection(alice, c.id)).templates.map((t) => t.slug)).toEqual(["t1"]);
    expect((await svc.collectionsContaining(alice, t1)).data).toEqual([c.id]);

    // Bob can't see, change or add to Alice's collection.
    await expect(svc.collection(bob, c.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.addToCollection(bob, c.id, t2)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.deleteCollection(bob, c.id)).rejects.toBeInstanceOf(NotFoundException);
    expect((await svc.collectionsContaining(bob, t1)).data).toEqual([]);

    await svc.deleteCollection(alice, c.id);
    expect((await svc.collections(alice)).data).toEqual([]);
  });

  it("contact messages are stored and rate limited per IP", async () => {
    const contact = new ContactService(prisma);
    const msg = contactBody.parse({
      name: "Jane",
      email: "Jane@Example.com",
      topic: "printing",
      message: "Do you print A1 posters?",
      phone: "",
    });
    for (let i = 0; i < 5; i++) await contact.submit(msg, "10.0.0.1", null);
    await expect(contact.submit(msg, "10.0.0.1", null)).rejects.toBeInstanceOf(HttpException);
    await contact.submit(msg, "10.0.0.2", null);
    const stored = await prisma.contactMessage.findFirstOrThrow();
    expect(stored.email).toBe("jane@example.com");
    expect(stored.phone).toBeNull();
    expect(() => contactBody.parse({ ...msg, website: "spam.example" })).toThrow();
  });
});
