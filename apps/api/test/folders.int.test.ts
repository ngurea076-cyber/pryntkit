import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DesignsService } from "../src/designs/designs.service.js";
import { DesignFoldersService, deleteFolderQuery } from "../src/designs/folders.service.js";
import { resetDatabase } from "./db.js";
import { testServices } from "./helpers.js";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Design folders (database)", () => {
  let prisma: PrismaClient;
  let folders: DesignFoldersService;
  let designs: DesignsService;
  let alice: string;
  let bob: string;
  let templateId: string;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    folders = new DesignFoldersService(prisma);
    designs = testServices(prisma).designs;
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const mk = (name: string) =>
      prisma.user.create({ data: { id: randomUUID(), name, email: `${randomUUID()}@t.local`, emailVerified: true } });
    alice = (await mk("Alice")).id;
    bob = (await mk("Bob")).id;
    const cat = await prisma.category.create({ data: { slug: "c", name: "C" } });
    const t = await prisma.template.create({
      data: {
        slug: "t", title: "Church Poster", description: "d", categoryId: cat.id, status: "PUBLISHED", publishedAt: new Date(),
        access: "FREE", priceCents: 0, width: 210, height: 297, unit: "MM", sizeLabel: "A4", orientation: "PORTRAIT", previewUrl: "/p.svg", tags: [],
      },
    });
    const document = {
      schemaVersion: 1,
      canvas: { width: 600, height: 848.53 },
      physical: { width: 210, height: 297, unit: "mm" },
      pages: [{ id: "p", background: "#ffffff", elements: [{ id: "x", type: "text", x: 0, y: 0, width: 500, height: 50, text: "Hi", fontFamily: "sans", fontSize: 30, color: "#000000" }] }],
    };
    const fields = [{ key: "x", label: "X", type: "text", targets: [{ elementId: "x", property: "text" }], default: "Hi" }];
    const v = await prisma.templateVersion.create({ data: { templateId: t.id, version: 1, document, fields, contentHash: "t" } });
    await prisma.template.update({ where: { id: t.id }, data: { currentVersionId: v.id } });
    templateId = t.id;
  });

  afterAll(async () => prisma.$disconnect());

  it("creates, renames and lists folders with counts; names are unique per user", async () => {
    const f = await folders.create(alice, "Weddings");
    await expect(folders.create(alice, "Weddings")).rejects.toBeInstanceOf(ConflictException);
    await folders.create(bob, "Weddings"); // other users may reuse names
    await folders.rename(alice, f.id, "Weddings 2026");
    const { id } = await designs.create(alice, templateId);
    await folders.move(alice, id, f.id);
    expect(await folders.list(alice)).toEqual({ data: [expect.objectContaining({ name: "Weddings 2026", designCount: 1 })], unfiledCount: 0 });
  });

  it("filters, searches and sorts the design list without changing edit times when moving", async () => {
    const f = await folders.create(alice, "Church");
    const a = await designs.create(alice, templateId);
    const b = await designs.create(alice, templateId);
    await designs.update(alice, b.id, { revision: 1, title: "Easter service" });
    const before = (await designs.get(alice, a.id)).updatedAt;
    await folders.move(alice, a.id, f.id);
    expect((await designs.get(alice, a.id)).updatedAt).toEqual(before);

    expect((await designs.list(alice, { folder: f.id, sort: "updated" })).data.map((d) => d.id)).toEqual([a.id]);
    expect((await designs.list(alice, { folder: "none", sort: "updated" })).data.map((d) => d.id)).toEqual([b.id]);
    expect((await designs.list(alice, { q: "easter", sort: "updated" })).data.map((d) => d.id)).toEqual([b.id]);
    expect((await designs.list(alice, { q: "church poster", sort: "title" })).data).toHaveLength(2);
  });

  it("enforces ownership of folders and designs", async () => {
    const mine = await folders.create(alice, "Mine");
    const { id } = await designs.create(alice, templateId);
    await expect(folders.rename(bob, mine.id, "x")).rejects.toBeInstanceOf(NotFoundException);
    await expect(folders.move(bob, id, null)).rejects.toBeInstanceOf(NotFoundException);
    const bobs = await folders.create(bob, "Bob");
    await expect(folders.move(alice, id, bobs.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(folders.remove(bob, mine.id, deleteFolderQuery.parse({}))).rejects.toBeInstanceOf(NotFoundException);
  });

  it("keeps designs when a folder is deleted, unless explicitly confirmed", async () => {
    const f = await folders.create(alice, "Events");
    const { id } = await designs.create(alice, templateId);
    await folders.move(alice, id, f.id);
    expect(await folders.remove(alice, f.id, deleteFolderQuery.parse({}))).toEqual({ deleted: true, deletedDesigns: 0 });
    expect((await designs.get(alice, id)).id).toBe(id);
    expect((await designs.list(alice, { folder: "none", sort: "updated" })).data).toHaveLength(1);

    const g = await folders.create(alice, "Old");
    await folders.move(alice, id, g.id);
    await expect(folders.remove(alice, g.id, deleteFolderQuery.parse({ deleteDesigns: "1", confirm: "wrong" }))).rejects.toBeInstanceOf(BadRequestException);
    expect(await folders.remove(alice, g.id, deleteFolderQuery.parse({ deleteDesigns: "1", confirm: "Old" }))).toEqual({ deleted: true, deletedDesigns: 1 });
    await expect(designs.get(alice, id)).rejects.toBeInstanceOf(NotFoundException);
  });
});
