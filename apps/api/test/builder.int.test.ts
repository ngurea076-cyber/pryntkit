import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { blankDocument, BuilderService, createTemplateBody } from "../src/admin/builder/builder.controller.js";
import { AuditService } from "../src/audit/audit.service.js";
import type { AuthenticatedRequest } from "../src/auth/auth.types.js";
import { resetDatabase } from "./db.js";
import { testServices } from "./helpers.js";

const url = process.env.TEST_DATABASE_URL;
const req = { ip: "127.0.0.1", headers: {} } as unknown as AuthenticatedRequest;

describe("blankDocument", () => {
  it("matches the paper proportions", () => {
    const a4 = blankDocument({ width: 210, height: 297, unit: "mm" });
    expect(a4.canvas).toEqual({ width: 600, height: 848.57 });
    expect(blankDocument({ width: 85, height: 55, unit: "mm" }).canvas.width).toBe(850);
  });
});

describe.skipIf(!url)("Template builder (database)", () => {
  let prisma: PrismaClient;
  let builder: BuilderService;
  let admin: string;
  let categoryId: string;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    builder = new BuilderService(prisma, new AuditService(prisma), testServices(prisma).assets);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = (await prisma.user.create({ data: { id: randomUUID(), name: "Designer", email: "d@t.local", role: "template_designer" } })).id;
    categoryId = (await prisma.category.create({ data: { slug: "posters", name: "Posters" } })).id;
  });

  afterAll(async () => prisma.$disconnect());

  const draftWith = (text: string) => {
    const doc = blankDocument({ width: 210, height: 297, unit: "mm" });
    doc.pages[0]!.elements.push({
      id: "headline", type: "text", x: 40, y: 40, width: 520, height: 80, text, fontFamily: "sans", fontSize: 48,
      fontWeight: 800, italic: false, color: "#111111", align: "left", lineHeight: 1.2, letterSpacing: 0, uppercase: false,
    });
    const fields = [{ key: "headline", label: "Headline", type: "text", targets: [{ elementId: "headline", property: "text" }], default: text, maxLength: 40 }];
    return { document: doc, fields };
  };

  it("creates a draft, saves, publishes versions and keeps existing designs pinned", async () => {
    const t = await builder.create(admin, createTemplateBody.parse({ title: "Gala Poster", slug: "gala-poster", categoryId, size: "A4" }), req);
    await expect(builder.create(admin, createTemplateBody.parse({ title: "Again", slug: "gala-poster", categoryId, size: "A4" }), req)).rejects.toBeInstanceOf(ConflictException);
    await expect(builder.publish(admin, t.id, req)).rejects.toThrow(/Add some content/);

    await builder.saveDraft(admin, t.id, draftWith("Gala Night"));
    const loaded = await builder.load(t.id);
    expect(loaded).toMatchObject({ publishedVersion: null, hasUnpublishedChanges: true });

    expect(await builder.publish(admin, t.id, req)).toEqual({ version: 1, unchanged: false });
    const published = await prisma.template.findUniqueOrThrow({ where: { id: t.id } });
    expect(published).toMatchObject({ status: "PUBLISHED", previewUrl: "/api/v1/templates/gala-poster/preview.svg?v=1" });
    expect((await builder.load(t.id)).hasUnpublishedChanges).toBe(false);
    expect(await builder.previewSvg("gala-poster")).toContain("Gala Night");

    // A customer design pinned to v1…
    const customer = await prisma.user.create({ data: { id: randomUUID(), name: "C", email: "c@t.local" } });
    const { designs } = testServices(prisma);
    const { id: designId } = await designs.create(customer.id, t.id);

    // …is unaffected by publishing v2.
    await builder.saveDraft(admin, t.id, draftWith("Charity Gala"));
    expect(await builder.publish(admin, t.id, req)).toEqual({ version: 2, unchanged: false });
    expect((await designs.get(customer.id, designId)).templateVersion).toBe(1);
    expect(await builder.previewSvg("gala-poster")).toContain("Charity Gala");
    expect(await builder.publish(admin, t.id, req)).toEqual({ version: 2, unchanged: true });
  });

  it("rejects invalid drafts and fields that target locked or missing properties", async () => {
    const t = await builder.create(admin, createTemplateBody.parse({ title: "Card", slug: "card", categoryId, size: "BUSINESS_CARD" }), req);
    const bad = draftWith("x");
    (bad.document.pages[0]!.elements[0] as { fontSize: number }).fontSize = -5;
    await expect(builder.saveDraft(admin, t.id, bad)).rejects.toBeInstanceOf(BadRequestException);

    const wrongTarget = draftWith("x");
    wrongTarget.fields[0]!.targets = [{ elementId: "missing", property: "text" }];
    const saved = await builder.saveDraft(admin, t.id, wrongTarget);
    expect(saved.problems[0]).toMatch(/missing element/);
    await expect(builder.publish(admin, t.id, req)).rejects.toThrow(/Fix these before publishing/);
  });
});

describe.skipIf(!url)("Template images (database)", () => {
  let prisma: PrismaClient;
  let builder: BuilderService;
  let assets: ReturnType<typeof testServices>["assets"];
  let admin: string;
  let categoryId: string;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    const t = testServices(prisma);
    assets = t.assets;
    builder = new BuilderService(prisma, new AuditService(prisma), assets);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = (await prisma.user.create({ data: { id: randomUUID(), name: "Designer", email: "d@t.local", role: "template_designer" } })).id;
    categoryId = (await prisma.category.create({ data: { slug: "posters", name: "Posters" } })).id;
  });

  afterAll(async () => prisma.$disconnect());

  it("uploads artwork, embeds it in published previews and blocks deleting images in use", async () => {
    const { default: sharp } = await import("sharp");
    const logo = await sharp({ create: { width: 400, height: 200, channels: 4, background: { r: 15, g: 118, b: 110, alpha: 0.5 } } }).png().toBuffer();
    const asset = await assets.create(admin, { buffer: logo, size: logo.length, originalname: "church-logo.png" }, req);
    expect(asset).toMatchObject({ name: "church-logo", width: 400, height: 200, mimeType: "image/png" });
    expect(asset.url).toBe(`/api/v1/template-assets/${asset.id}/content`);
    expect((await assets.list()).data.map((a) => a.id)).toEqual([asset.id]);
    expect((await assets.content(asset.id, "full")).contentType).toBe("image/png");

    const t = await builder.create(admin, createTemplateBody.parse({ title: "Logo Poster", slug: "logo-poster", categoryId, size: "A4" }), req);
    const doc = blankDocument({ width: 210, height: 297, unit: "mm" });
    doc.pages[0]!.elements.push({ id: "logo", type: "image", x: 100, y: 100, width: 400, height: 200, src: asset.url, fit: "contain" });
    await builder.saveDraft(admin, t.id, { document: doc, fields: [] });
    await builder.publish(admin, t.id, req);

    const svg = await builder.previewSvg("logo-poster");
    expect(svg).toContain("data:image/png;base64,");
    expect(svg).not.toContain("/api/v1/template-assets/");

    await expect(assets.remove(admin, asset.id, req)).rejects.toThrow(/used by a template/);

    const spare = await assets.create(admin, { buffer: logo, size: logo.length, originalname: "spare.png" }, req);
    expect(await assets.remove(admin, spare.id, req)).toEqual({ deleted: true });
  });

  it("rejects non-images and SVG files", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await expect(assets.create(admin, { buffer: svg, size: svg.length, originalname: "x.svg" }, req)).rejects.toThrow(/JPG, PNG or WebP/);
  });
});

describe.skipIf(!url)("Multi-page templates and groups (database)", () => {
  let prisma: PrismaClient;
  let builder: BuilderService;
  let admin: string;
  let categoryId: string;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    builder = new BuilderService(prisma, new AuditService(prisma), testServices(prisma).assets);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = (await prisma.user.create({ data: { id: randomUUID(), name: "Designer", email: "d@t.local", role: "template_designer" } })).id;
    categoryId = (await prisma.category.create({ data: { slug: "menus", name: "Menus" } })).id;
  });

  afterAll(async () => prisma.$disconnect());

  it("creates a multi-page template, keeps groups and exports every page", async () => {
    const t = await builder.create(admin, createTemplateBody.parse({ title: "Wedding Programme", slug: "programme", categoryId, size: "A5", pages: 4 }), req);
    const loaded = await builder.load(t.id);
    expect((loaded.document as { pages: unknown[] }).pages).toHaveLength(4);
    expect((await prisma.template.findUniqueOrThrow({ where: { id: t.id } })).pageCount).toBe(4);

    const doc = blankDocument({ width: 148, height: 210, unit: "mm" }, 4);
    doc.pages.forEach((p, i) =>
      p.elements.push(
        { id: `title-${i}`, type: "text", x: 40, y: 40, width: 500, height: 60, text: `Page ${i + 1}`, fontFamily: "serif", fontSize: 40, fontWeight: 400, italic: false, color: "#111111", align: "center", lineHeight: 1.2, letterSpacing: 0, uppercase: false, groupId: `group-${i + 1}` },
        { id: `rule-${i}`, type: "rect", x: 40, y: 110, width: 500, height: 2, fill: "#c2410c", groupId: `group-${i + 1}` },
      ),
    );
    await builder.saveDraft(admin, t.id, { document: doc, fields: [{ key: "names", label: "Names", type: "text", targets: [{ elementId: "title-0", property: "text" }], default: "Page 1", maxLength: 40 }] });
    await builder.publish(admin, t.id, req);

    const v = await prisma.templateVersion.findFirstOrThrow({ where: { templateId: t.id } });
    const saved = v.document as { pages: { elements: { groupId?: string }[] }[] };
    expect(saved.pages).toHaveLength(4);
    expect(saved.pages[2]!.elements.map((e) => e.groupId)).toEqual(["group-3", "group-3"]);

    // A customer's PDF contains all four pages.
    const customer = await prisma.user.create({ data: { id: randomUUID(), name: "C", email: "c@t.local" } });
    const { designs } = testServices(prisma);
    const { id } = await designs.create(customer.id, t.id);
    await designs.update(customer.id, id, { revision: 1, values: { names: "Achieng & Brian" } });
    const pdf = await designs.export(customer.id, id, (await import("../src/designs/designs.service.js")).exportQuery.parse({ format: "pdf" }));
    const pages = pdf.body.toString("latin1").match(/\/Type \/Page\b/g) ?? [];
    expect(pages).toHaveLength(4);
  });

  it("rejects invalid group ids", async () => {
    const t = await builder.create(admin, createTemplateBody.parse({ title: "Bad", slug: "bad", categoryId, size: "A4" }), req);
    const doc = blankDocument({ width: 210, height: 297, unit: "mm" });
    doc.pages[0]!.elements.push({ id: "r", type: "rect", x: 0, y: 0, width: 10, height: 10, fill: "#000000", groupId: "bad id!" } as never);
    await expect(builder.saveDraft(admin, t.id, { document: doc, fields: [] })).rejects.toThrow(/invalid values/);
  });

  it("stores an uploaded listing thumbnail as a 1:1 square and falls back to the preview when removed", async () => {
    const { default: sharp } = await import("sharp");
    const { TemplateThumbnailService, listingImage } = await import("../src/admin/assets/template-thumbnail.js");
    const { testStorage } = await import("./helpers.js");
    const thumbs = new TemplateThumbnailService(prisma, testStorage(), new AuditService(prisma));
    const t = await builder.create(admin, createTemplateBody.parse({ title: "Thumb", slug: "thumb", categoryId, size: "A4" }), req);
    const wide = await sharp({ create: { width: 900, height: 450, channels: 3, background: "#0f766e" } }).png().toBuffer();

    const first = await thumbs.set(admin, t.id, { buffer: wide }, req);
    expect(first).toMatchObject({ cropped: true, thumbnailUrl: expect.stringMatching(/^\/api\/v1\/template-thumbnails\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/) });
    expect(first.thumbnailUrl).toContain(t.id);
    const file = first.thumbnailUrl.split("/").pop()!;
    const obj = await thumbs.content(t.id, file);
    expect(obj.contentType).toBe("image/jpeg");
    expect(await sharp(obj.body).metadata()).toMatchObject({ width: 1200, height: 1200, format: "jpeg" });

    const row = await prisma.template.findUniqueOrThrow({ where: { id: t.id } });
    expect(listingImage(row)).toBe(first.thumbnailUrl);

    // Replacing invalidates the old file; tiny images are refused.
    const second = await thumbs.set(admin, t.id, { buffer: wide }, req);
    expect(second.thumbnailUrl).not.toBe(first.thumbnailUrl);
    await expect(thumbs.content(t.id, file)).rejects.toThrow(/not found/);
    const tiny = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#000000" } }).png().toBuffer();
    await expect(thumbs.set(admin, t.id, { buffer: tiny }, req)).rejects.toBeInstanceOf(BadRequestException);

    expect(await thumbs.clear(admin, t.id, req)).toEqual({ thumbnailUrl: row.previewUrl });
    expect(listingImage(await prisma.template.findUniqueOrThrow({ where: { id: t.id } }))).toBe(row.previewUrl);
  });
});
