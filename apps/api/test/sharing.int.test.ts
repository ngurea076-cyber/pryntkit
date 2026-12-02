import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { listTemplatesQuery } from "../src/catalog/catalog.schemas.js";
import { CatalogService } from "../src/catalog/catalog.service.js";
import type { DesignsService } from "../src/designs/designs.service.js";
import type { TemplateSharesService } from "../src/sharing/template-shares.service.js";
import { resetDatabase } from "./db.js";
import { testServices } from "./helpers.js";

const url = process.env.TEST_DATABASE_URL;

const document = {
  schemaVersion: 1,
  canvas: { width: 600, height: 848 },
  physical: { width: 210, height: 297, unit: "mm" },
  bleed: 3,
  pages: [{ id: "p1", background: "#ffffff", elements: [{ id: "title", type: "text", x: 40, y: 40, width: 520, height: 80, text: "Hello", fontFamily: "sans", fontSize: 40, color: "#111111" }] }],
};
const fields = [{ key: "title", label: "Title", type: "text", targets: [{ elementId: "title", property: "text" }], default: "Hello", maxLength: 30 }];

describe.skipIf(!url)("Private templates shared by invitation (database)", () => {
  let prisma: PrismaClient;
  let shares: TemplateSharesService;
  let designs: DesignsService;
  let catalog: CatalogService;
  let admin: string;
  let invitee: string;
  let stranger: string;
  let privateId: string;
  const previousVerification = process.env.AUTH_REQUIRE_EMAIL_VERIFICATION;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    const t = testServices(prisma);
    shares = t.shares;
    designs = t.designs;
    catalog = new CatalogService(prisma);
  });

  beforeEach(async () => {
    process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = "true";
    await resetDatabase(prisma);
    const mk = (name: string, email: string, verified = true) =>
      prisma.user.create({ data: { id: randomUUID(), name, email, emailVerified: verified } });
    admin = (await mk("Admin", `${randomUUID()}@t.local`)).id;
    invitee = (await mk("Invitee", "Client@Example.test")).id;
    stranger = (await mk("Stranger", `${randomUUID()}@t.local`)).id;
    const cat = await prisma.category.create({ data: { slug: "c", name: "C" } });
    const t = await prisma.template.create({
      data: {
        slug: "client-poster", title: "Client poster", description: "d", categoryId: cat.id, status: "PUBLISHED", publishedAt: new Date(),
        access: "FREE", priceCents: 0, width: 210, height: 297, unit: "MM", sizeLabel: "A4", orientation: "PORTRAIT", previewUrl: "/p.svg", tags: [],
        isPrivate: true,
      },
    });
    const v = await prisma.templateVersion.create({ data: { templateId: t.id, version: 1, document, fields, contentHash: "h" } });
    await prisma.template.update({ where: { id: t.id }, data: { currentVersionId: v.id } });
    privateId = t.id;
  });

  afterAll(async () => {
    process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = previousVerification;
    await prisma.$disconnect();
  });

  it("keeps private templates out of the marketplace and the guest editor", async () => {
    const list = await catalog.list(listTemplatesQuery.parse({}));
    expect(list.data.map((t) => t.id)).not.toContain(privateId);
    await expect(catalog.detail("client-poster")).rejects.toBeInstanceOf(NotFoundException);
    await expect(catalog.editor("client-poster")).rejects.toBeInstanceOf(NotFoundException);
  });

  it("invites by email (case-insensitive) and shows the template to that user only", async () => {
    const res = await shares.invite(admin, privateId, { email: "client@example.test", permission: "USE" });
    expect(res).toMatchObject({ email: "client@example.test", permission: "USE", url: "http://localhost:3000/shared/client-poster" });

    expect((await shares.sharedWithMe(invitee)).data.map((t) => t.slug)).toEqual(["client-poster"]);
    expect(await shares.sharedDetail(invitee, "client-poster")).toMatchObject({ permission: "USE", customizable: true });
    expect((await shares.sharedWithMe(stranger)).data).toEqual([]);
    await expect(shares.sharedDetail(stranger, "client-poster")).rejects.toBeInstanceOf(NotFoundException);
    expect(await shares.sharedPreviewSvg(invitee, "client-poster")).toContain("<svg");
  });

  it("lets 'use' invitees customize, but not 'view' invitees or strangers", async () => {
    await shares.invite(admin, privateId, { email: "client@example.test", permission: "VIEW" });
    await expect(designs.create(invitee, privateId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(designs.create(stranger, privateId)).rejects.toBeInstanceOf(NotFoundException);

    await shares.invite(admin, privateId, { email: "client@example.test", permission: "USE" });
    const { id } = await designs.create(invitee, privateId);
    expect((await designs.get(invitee, id)).access).toMatchObject({ canEdit: true, canDownload: true });
  });

  it("revoking ends access to existing designs; re-inviting restores it", async () => {
    await shares.invite(admin, privateId, { email: "client@example.test", permission: "USE" });
    const { id } = await designs.create(invitee, privateId);
    const [share] = (await shares.list(privateId)).data;
    await shares.revoke(privateId, share!.id);

    expect((await designs.get(invitee, id)).access).toMatchObject({ canEdit: false, canDownload: false, reason: "SHARE_ENDED" });
    expect((await shares.sharedWithMe(invitee)).data).toEqual([]);
    expect((await shares.list(privateId)).data[0]).toMatchObject({ status: "revoked" });

    await shares.invite(admin, privateId, { email: "client@example.test", permission: "USE" });
    expect((await designs.get(invitee, id)).access.canEdit).toBe(true);
  });

  it("expired invitations stop working", async () => {
    await shares.invite(admin, privateId, { email: "client@example.test", permission: "USE", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    await prisma.templateShare.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await shares.sharedWithMe(invitee)).data).toEqual([]);
    expect((await shares.list(privateId)).data[0]).toMatchObject({ status: "expired" });
  });

  it("requires a verified email when verification is enabled", async () => {
    await shares.invite(admin, privateId, { email: "client@example.test", permission: "USE" });
    await prisma.user.update({ where: { id: invitee }, data: { emailVerified: false } });
    expect(await shares.sharedWithMe(invitee)).toMatchObject({ data: [], verificationRequired: true });
    process.env.AUTH_REQUIRE_EMAIL_VERIFICATION = "false";
    expect((await shares.sharedWithMe(invitee)).data).toHaveLength(1);
  });

  it("only invites to private templates", async () => {
    await prisma.template.update({ where: { id: privateId }, data: { isPrivate: false } });
    await expect(shares.invite(admin, privateId, { email: "client@example.test", permission: "USE" })).rejects.toBeInstanceOf(BadRequestException);
  });
});
