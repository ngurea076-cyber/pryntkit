import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogService } from "../src/catalog/catalog.service.js";
import { DesignsService, exportQuery } from "../src/designs/designs.service.js";
import { testServices } from "./helpers.js";
import { resetDatabase } from "./db.js";

const url = process.env.TEST_DATABASE_URL;

const document = {
  schemaVersion: 1,
  canvas: { width: 600, height: 848 },
  physical: { width: 210, height: 297, unit: "mm" },
  bleed: 3,
  pages: [
    {
      id: "p1",
      background: "#ffffff",
      elements: [
        { id: "title", type: "text", x: 40, y: 40, width: 520, height: 80, text: "Hello", fontFamily: "sans", fontSize: 40, color: "#111111" },
        { id: "qr", type: "qr", x: 400, y: 600, width: 150, height: 150, content: "https://example.co.ke", foreground: "#000000", background: "#ffffff" },
      ],
    },
  ],
};
const fields = [
  { key: "title", label: "Title", type: "text", targets: [{ elementId: "title", property: "text" }], default: "Hello", maxLength: 30, required: true },
  { key: "qr", label: "QR", type: "qr", targets: [{ elementId: "qr", property: "content" }], default: "https://example.co.ke", qrTypes: ["url"] },
];

describe.skipIf(!url)("DesignsService (database)", () => {
  let prisma: PrismaClient;
  let svc: DesignsService;
  let alice: string;
  let bob: string;
  let freeId: string;
  let premiumId: string;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    svc = testServices(prisma).designs;
  });

  beforeEach(async () => {
    await resetDatabase(prisma);

    const mk = (name: string) =>
      prisma.user.create({ data: { id: randomUUID(), name, email: `${randomUUID()}@t.local`, emailVerified: true } });
    alice = (await mk("Alice")).id;
    bob = (await mk("Bob")).id;
    const cat = await prisma.category.create({ data: { slug: "c", name: "C" } });

    const mkTemplate = async (slug: string, premium: boolean) => {
      const t = await prisma.template.create({
        data: {
          slug, title: slug, description: "d", categoryId: cat.id, status: "PUBLISHED", publishedAt: new Date(),
          access: premium ? "PREMIUM" : "FREE", priceCents: premium ? 20_000 : 0, width: 210, height: 297, unit: "MM",
          sizeLabel: "A4", orientation: "PORTRAIT", previewUrl: "/p.svg", tags: [],
        },
      });
      const v = await prisma.templateVersion.create({ data: { templateId: t.id, version: 1, document, fields, contentHash: slug } });
      await prisma.template.update({ where: { id: t.id }, data: { currentVersionId: v.id } });
      return t.id;
    };
    freeId = await mkTemplate("free", false);
    premiumId = await mkTemplate("premium", true);
  });

  afterAll(async () => prisma.$disconnect());

  it("creates designs from free templates with default values", async () => {
    const { id } = await svc.create(alice, freeId);
    const d = await svc.get(alice, id);
    expect(d).toMatchObject({ revision: 1, values: { title: "Hello", qr: "https://example.co.ke" }, access: { canEdit: true } });
    expect(await prisma.designRevision.count({ where: { designId: id } })).toBe(1);
  });

  it("refuses premium templates until access is purchased", async () => {
    await expect(svc.create(alice, premiumId)).rejects.toBeInstanceOf(ForbiddenException);
    // A guest draft doesn't get around payment.
    await expect(svc.create(alice, premiumId, { values: { title: "Free ride" } })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("serves the guest editor for free templates only", async () => {
    const catalog = new CatalogService(prisma);
    expect(await catalog.editor("free")).toMatchObject({ template: { id: freeId, access: "free" }, fields: [{ key: "title" }, { key: "qr" }] });
    await expect(catalog.editor("premium")).rejects.toBeInstanceOf(ForbiddenException);
    await expect(catalog.editor("missing")).rejects.toBeInstanceOf(NotFoundException);
  });

  it("keeps a guest draft on sign-in, dropping only invalid or unknown entries", async () => {
    const { id } = await svc.create(alice, freeId, {
      values: { title: "Gala Night", qr: "javascript:alert(1)", fontSize: "99" },
      title: "Guest poster",
    });
    const d = await svc.get(alice, id);
    expect(d).toMatchObject({ title: "Guest poster", values: { title: "Gala Night", qr: "https://example.co.ke" } });
    expect(d.values).not.toHaveProperty("fontSize");
  });

  it("saves valid edits, bumps the revision and records history", async () => {
    const { id } = await svc.create(alice, freeId);
    const saved = await svc.update(alice, id, { revision: 1, values: { title: "Gala Night" }, title: "My gala poster" });
    expect(saved).toMatchObject({ revision: 2, title: "My gala poster", warnings: [] });
    expect((await svc.revisions(alice, id)).data.map((r) => r.revision)).toEqual([2, 1]);
  });

  it("rejects locked properties and invalid values", async () => {
    const { id } = await svc.create(alice, freeId);
    await expect(svc.update(alice, id, { revision: 1, values: { fontSize: "99" } })).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.update(alice, id, { revision: 1, values: { qr: "javascript:alert(1)" } })).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.update(alice, id, { revision: 1, values: { title: "" } })).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect((await svc.get(alice, id)).revision).toBe(1);
  });

  it("detects concurrent edits with optimistic concurrency", async () => {
    const { id } = await svc.create(alice, freeId);
    await svc.update(alice, id, { revision: 1, values: { title: "Tab A" } });
    await expect(svc.update(alice, id, { revision: 1, values: { title: "Tab B" } })).rejects.toBeInstanceOf(ConflictException);
    expect((await svc.get(alice, id)).values.title).toBe("Tab A");
  });

  it("restores and duplicates designs", async () => {
    const { id } = await svc.create(alice, freeId);
    await svc.update(alice, id, { revision: 1, values: { title: "Second" } });
    const restored = await svc.restore(alice, id, { revision: 2, fromRevision: 1 });
    expect(restored.revision).toBe(3);
    expect((await svc.get(alice, id)).values.title).toBe("Hello");
    const copy = await svc.duplicate(alice, id);
    expect((await svc.get(alice, copy.id)).title).toBe("free (copy)");
  });

  it("keeps designs private to their owner", async () => {
    const { id } = await svc.create(alice, freeId);
    await expect(svc.get(bob, id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.update(bob, id, { revision: 1, values: { title: "Hacked" } })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.export(bob, id, exportQuery.parse({ format: "svg" }))).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.remove(bob, id)).rejects.toBeInstanceOf(NotFoundException);
    expect((await svc.list(bob)).data).toEqual([]);
  });

  it("exports print-size vector SVG with the customer's text and optional bleed", async () => {
    const { id } = await svc.create(alice, freeId);
    await svc.update(alice, id, { revision: 1, values: { title: "Harambee <2026>" } });
    const plain = await svc.export(alice, id, exportQuery.parse({ format: "svg" }));
    expect(plain.body.toString()).toContain('width="210mm" height="297mm"');
    expect(plain.body.toString()).toContain("Harambee &lt;2026&gt;");
    expect(plain.body.toString()).not.toContain("<image");
    const bleed = await svc.export(alice, id, exportQuery.parse({ format: "svg", bleed: "1" }));
    expect(bleed.body.toString()).toContain('width="216mm" height="303mm"');
    expect(bleed.filename).toBe("free-print-bleed.svg");

    const pdf = await svc.export(alice, id, exportQuery.parse({}));
    expect(pdf.contentType).toBe("application/pdf");
    expect(pdf.body.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.body.toString("latin1")).toContain("/FontFile2");
    expect(pdf.filename).toBe("free.pdf");

    const png = await svc.export(alice, id, exportQuery.parse({ format: "png", dpi: "72" }));
    expect(png.contentType).toBe("image/png");
    // A4 at 72 DPI = 595 × 842 px; PNG stores width/height at bytes 16–23.
    expect([png.body.readUInt32BE(16), png.body.readUInt32BE(20)]).toEqual([595, 842]);
  });

  it("validates QR content against the field's allowed types", async () => {
    const { id } = await svc.create(alice, freeId);
    expect(await svc.validateQr(alice, id, { field: "qr", content: "https://pryntkit.co.ke" })).toEqual({ ok: true, type: "url" });
    expect((await svc.validateQr(alice, id, { field: "qr", content: "tel:+254700000000" })).ok).toBe(false);
  });
});
