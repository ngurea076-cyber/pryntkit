import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { BadRequestException, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DesignsService } from "../src/designs/designs.service.js";
import { exportQuery } from "../src/designs/designs.service.js";
import type { UploadsService } from "../src/uploads/uploads.service.js";
import { resetDatabase } from "./db.js";
import { testServices } from "./helpers.js";

const url = process.env.TEST_DATABASE_URL;

/** 1200×600 JPEG with EXIF (including GPS) to prove metadata is stripped. */
async function photoWithGps(): Promise<Buffer> {
  return sharp({ create: { width: 1200, height: 600, channels: 3, background: "#d94f2b" } })
    .withExif({ IFD0: { Make: "TestCam" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "1/1 17/1 0/1" } })
    .jpeg()
    .toBuffer();
}

describe.skipIf(!url)("Uploads & photo fields (database)", () => {
  let prisma: PrismaClient;
  let uploads: UploadsService;
  let designs: DesignsService;
  let alice: string;
  let bob: string;
  let templateId: string;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    ({ uploads, designs } = testServices(prisma));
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
        slug: "photo", title: "Photo post", description: "d", categoryId: cat.id, status: "PUBLISHED", publishedAt: new Date(),
        access: "FREE", priceCents: 0, width: 1080, height: 1080, unit: "PX", sizeLabel: "Instagram post", orientation: "SQUARE", previewUrl: "/p.svg", tags: [],
      },
    });
    const document = {
      schemaVersion: 1,
      canvas: { width: 600, height: 600 },
      physical: { width: 1080, height: 1080, unit: "px" },
      pages: [{ id: "p", background: "#ffffff", elements: [{ id: "photo", type: "image", x: 100, y: 100, width: 400, height: 400, src: "", placeholder: "Your photo" }] }],
    };
    const fields = [{ key: "photo", label: "Photo", type: "image", targets: [{ elementId: "photo", property: "src" }], default: "" }];
    const v = await prisma.templateVersion.create({ data: { templateId: t.id, version: 1, document, fields, contentHash: "photo" } });
    await prisma.template.update({ where: { id: t.id }, data: { currentVersionId: v.id } });
    templateId = t.id;
  });

  afterAll(async () => prisma.$disconnect());

  it("re-encodes uploads and strips metadata such as GPS location", async () => {
    const original = await photoWithGps();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    const up = await uploads.create(alice, { buffer: original, size: original.length });
    expect(up).toMatchObject({ width: 1200, height: 600, mimeType: "image/jpeg" });
    const stored = await uploads.content(alice, up.id, "full");
    expect((await sharp(stored.body).metadata()).exif).toBeUndefined();
    const thumb = await uploads.content(alice, up.id, "thumb");
    expect((await sharp(thumb.body).metadata()).width).toBe(480);
  });

  it("rejects files that aren't real images", async () => {
    const fake = Buffer.from("<svg onload=alert(1)>");
    await expect(uploads.create(alice, { buffer: fake, size: fake.length })).rejects.toBeInstanceOf(BadRequestException);
    // Real SVG files are refused too (they can carry scripts); only JPG/PNG/WebP are accepted.
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
    await expect(uploads.create(alice, { buffer: svg, size: svg.length })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("only serves uploads to their owner", async () => {
    const buf = await photoWithGps();
    const up = await uploads.create(alice, { buffer: buf, size: buf.length });
    await expect(uploads.content(bob, up.id, "full")).rejects.toBeInstanceOf(NotFoundException);
    await expect(uploads.remove(bob, up.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("uses only the owner's photos in designs, with server-side proportions, and embeds them in exports", async () => {
    const buf = await photoWithGps();
    const mine = await uploads.create(alice, { buffer: buf, size: buf.length });
    const theirs = await uploads.create(bob, { buffer: buf, size: buf.length });
    const { id } = await designs.create(alice, templateId);

    await expect(
      designs.update(alice, id, { revision: 1, values: { photo: JSON.stringify({ upload: theirs.id, zoom: 1, x: 0, y: 0, rotate: 0, flipX: false }) } }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    // A forged aspect ratio is replaced with the real one (1200/600 = 2).
    await designs.update(alice, id, { revision: 1, values: { photo: JSON.stringify({ upload: mine.id, zoom: 1.5, x: 0.5, y: 0, rotate: 0, flipX: false, aspect: 0.1 }) } });
    const saved = JSON.parse((await designs.get(alice, id)).values.photo!);
    expect(saved).toMatchObject({ upload: mine.id, zoom: 1.5, aspect: 2 });

    const svg = await designs.export(alice, id, exportQuery.parse({ format: "svg" }));
    expect(svg.body.toString()).toContain("data:image/jpeg;base64,");
    expect(svg.body.toString()).not.toContain("upload:");

    const png = await designs.export(alice, id, exportQuery.parse({ format: "png" }));
    const { data, info } = await sharp(png.body).raw().toBuffer({ resolveWithObject: true });
    const centre = ((info.height / 2) * info.width + info.width / 2) * info.channels;
    expect([data[centre], data[centre + 1], data[centre + 2]]).toEqual([0xd9, 0x4f, 0x2b].map((c) => expect.closeTo(c, 2) as unknown as number));

    const list = await designs.list(alice);
    expect(list.data[0]!.previewSvg).toContain("data:image/jpeg;base64,");
  });
});
