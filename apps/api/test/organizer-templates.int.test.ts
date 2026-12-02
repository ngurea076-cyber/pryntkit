import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { ConflictException, NotFoundException } from "@nestjs/common";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BuilderService } from "../src/admin/builder/builder.controller.js";
import { AuditService } from "../src/audit/audit.service.js";
import type { AuthenticatedRequest } from "../src/auth/auth.types.js";
import { published } from "../src/catalog/catalog.service.js";
import type { Env } from "../src/config/env.js";
import { EventCampaignsService } from "../src/events/event-campaigns.service.js";
import { OrganizerTemplatesService } from "../src/events/organizer-templates.js";
import { resetDatabase } from "./db.js";
import { testServices } from "./helpers.js";

const url = process.env.TEST_DATABASE_URL;
const req = { ip: "127.0.0.1", headers: {} } as unknown as AuthenticatedRequest;
const env = { APP_URL: "https://pryntkit.test" } as Env;

describe.skipIf(!url)("Organizer poster templates (database)", () => {
  let prisma: PrismaClient;
  let builder: BuilderService;
  let templates: OrganizerTemplatesService;
  let campaigns: EventCampaignsService;
  let assets: ReturnType<typeof testServices>["assets"];
  let alice: string;
  let bob: string;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    const audit = new AuditService(prisma);
    assets = testServices(prisma).assets;
    builder = new BuilderService(prisma, audit, assets);
    templates = new OrganizerTemplatesService(prisma, builder, assets);
    campaigns = new EventCampaignsService(prisma, env, audit);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const mk = (name: string) => prisma.user.create({ data: { id: randomUUID(), name, email: `${randomUUID()}@t.local`, emailVerified: true } });
    alice = (await mk("Alice organizer")).id;
    bob = (await mk("Bob organizer")).id;
    await prisma.category.create({ data: { slug: "posters", name: "Posters" } });
  });

  afterAll(async () => prisma.$disconnect());

  async function publishedTemplate(owner: string) {
    const t = await templates.create(owner, { title: "Summit Attending Poster", size: "INSTAGRAM_POST", pages: 1 }, req);
    const loaded = await builder.load(t.id, owner);
    const document = loaded.document as { pages: { elements: unknown[] }[] };
    document.pages[0]!.elements.push({ id: "name", type: "text", x: 40, y: 40, width: 500, height: 60, text: "Your Name", fontFamily: "sans", fontSize: 40, color: "#111111" });
    const fields = [{ key: "full_name", label: "Full name", type: "text", targets: [{ elementId: "name", property: "text" }], default: "Your Name" }];
    await builder.saveDraft(owner, t.id, { document, fields }, owner);
    await builder.publish(owner, t.id, req, owner);
    return t.id;
  }

  it("organizers build and publish private templates that never reach the marketplace", async () => {
    const id = await publishedTemplate(alice);
    const row = await prisma.template.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ ownerId: alice, status: "PUBLISHED" });
    expect(row.slug).toMatch(/^summit-attending-poster-[0-9a-f]{8}$/);
    expect(await prisma.template.count({ where: { ...published, id } })).toBe(0);
    await expect(builder.previewSvg(row.slug)).rejects.toBeInstanceOf(NotFoundException);

    const list = await templates.list(alice);
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({ id, publishedVersion: 1, campaigns: 0 });
    expect(list.data[0]!.previewSvg).toContain("Your Name");
    expect((await templates.list(bob)).data).toHaveLength(0);
  });

  it("other organizers and the staff builder can't open, edit or publish someone's template", async () => {
    const id = await publishedTemplate(alice);
    await expect(builder.load(id, bob)).rejects.toBeInstanceOf(NotFoundException);
    await expect(builder.load(id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(builder.saveDraft(bob, id, { document: {}, fields: [] }, bob)).rejects.toBeTruthy();
    await expect(builder.publish(bob, id, req, bob)).rejects.toBeInstanceOf(NotFoundException);
    await expect(builder.publish(bob, id, req)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("campaigns can use your own templates (listed first) but never another organizer's", async () => {
    const id = await publishedTemplate(alice);
    const choices = await campaigns.templates(alice);
    expect(choices[0]).toMatchObject({ id, own: true });
    expect((await campaigns.templates(bob)).some((t) => t.id === id)).toBe(false);
    await expect(campaigns.create(bob, { name: "Stolen", templateId: id, environment: "LIVE" })).rejects.toBeInstanceOf(NotFoundException);
    const c = await campaigns.create(alice, { name: "VIP — I Will Be Attending", templateId: id, environment: "LIVE" });
    expect(c.id).toBeTruthy();

    // Archiving is blocked while a campaign is open; allowed once it has ended.
    await expect(templates.archive(alice, id)).rejects.toBeInstanceOf(ConflictException);
    await expect(templates.archive(bob, id)).rejects.toBeInstanceOf(NotFoundException);
    await campaigns.update(alice, c.id, { status: "ENDED" });
    await templates.archive(alice, id);
    expect((await templates.list(alice)).data).toHaveLength(0);
    expect((await campaigns.templates(alice)).some((t) => t.id === id)).toBe(false);
  });

  it("each organizer has a separate image library", async () => {
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#0f766e" } }).png().toBuffer();
    const a = await assets.create(alice, { buffer: png, size: png.length, originalname: "logo.png" }, req, alice);
    expect((await assets.list(alice)).data.map((x) => x.id)).toEqual([a.id]);
    expect((await assets.list(bob)).data).toHaveLength(0);
    expect((await assets.list()).data).toHaveLength(0); // staff library
    await expect(assets.remove(bob, a.id, req, bob)).rejects.toBeInstanceOf(NotFoundException);
    await expect(assets.remove(alice, a.id, req)).rejects.toBeInstanceOf(NotFoundException);
    await assets.remove(alice, a.id, req, alice);
  });
});
