import "reflect-metadata";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { blogBody, categoryBody, ContentService } from "../src/content/content.service.js";
import { DEFAULT_PRINT_CATALOG, DEFAULT_TOOLS } from "../src/content/settings.schemas.js";
import { resetDatabase } from "./db.js";

const url = process.env.TEST_DATABASE_URL;
const admin = { id: "00000000-0000-4000-8000-000000000001", role: "super_admin" };
const customer = { id: "00000000-0000-4000-8000-000000000002", role: "customer" };

describe.skipIf(!url)("Admin-managed content (database)", () => {
  let prisma: PrismaClient;
  let svc: ContentService;

  beforeAll(() => {
    prisma = createPrismaClient(url);
    svc = new ContentService(prisma);
  });
  beforeEach(async () => resetDatabase(prisma));
  afterAll(async () => prisma.$disconnect());

  it("serves defaults until a setting is saved, then the saved value; reset restores defaults", async () => {
    expect(await svc.getSetting("nav.tools")).toMatchObject({ isDefault: true, value: DEFAULT_TOOLS });
    const tools = { tools: [{ id: "resize", label: "Resize", description: "Change size", icon: "crop", href: "/tools/resize" }] };
    await svc.putSetting(admin, "nav.tools", tools);
    expect(await svc.getSetting("nav.tools")).toMatchObject({ isDefault: false, value: tools });
    expect(await svc.resetSetting(admin, "nav.tools")).toMatchObject({ isDefault: true });
  });

  it("validates settings and checks the per-key permission", async () => {
    await expect(svc.putSetting(admin, "nav.tools", { tools: [{ id: "Bad Id", label: "x", href: "javascript:alert(1)" }] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.putSetting(customer, "print.catalog", DEFAULT_PRINT_CATALOG)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.getSetting("secrets")).rejects.toBeInstanceOf(NotFoundException);
    const dup = { ...DEFAULT_PRINT_CATALOG, items: [DEFAULT_PRINT_CATALOG.items[0]!, DEFAULT_PRINT_CATALOG.items[0]!] };
    await expect(svc.putSetting(admin, "print.catalog", dup)).rejects.toBeInstanceOf(BadRequestException);
    expect((await svc.putSetting(admin, "print.catalog", { ...DEFAULT_PRINT_CATALOG, designFee: 2000 })).value).toMatchObject({ designFee: 2000 });
  });

  it("checks each setting's own read permission in the admin panel", async () => {
    expect(await svc.adminSetting({ role: "print_operator" }, "print.catalog")).toMatchObject({ isDefault: true });
    await expect(svc.adminSetting({ role: "template_designer" }, "print.catalog")).rejects.toBeInstanceOf(ForbiddenException);
    expect(await svc.adminSetting({ role: "marketing_manager" }, "home.hero")).toMatchObject({ isDefault: true });
    await expect(svc.adminSetting({ role: "print_manager" }, "nav.tools")).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.adminSetting({ role: "customer" }, "home.hero")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("publishes blog posts, hides drafts and keeps URLs unique", async () => {
    const draft = await svc.createPost(blogBody.parse({ title: "Draft post", slug: "draft-post", excerpt: "Not ready yet at all.", category: "Tips", body: "Body text that is long enough." }));
    expect(draft.publishedAt).toBeNull();
    expect((await svc.publishedPosts()).data).toEqual([]);
    await expect(svc.publishedPost("draft-post")).rejects.toBeInstanceOf(NotFoundException);

    const live = await svc.updatePost(draft.id, { status: "PUBLISHED" });
    expect(live.publishedAt).toBeInstanceOf(Date);
    expect((await svc.publishedPosts("tips")).data.map((p) => p.slug)).toEqual(["draft-post"]);
    expect((await svc.publishedPost("draft-post")).body).toContain("long enough");

    await expect(svc.createPost(blogBody.parse({ title: "Other", slug: "draft-post", excerpt: "Another excerpt here.", category: "Tips", body: "Body text that is long enough." }))).rejects.toBeInstanceOf(ConflictException);
  });

  it("manages categories and refuses to delete one that has templates", async () => {
    const c = await svc.createCategory(categoryBody.parse({ name: "Calendars", slug: "calendars" }));
    await svc.updateCategory(c.id, { isActive: false, sortOrder: 5 });
    expect((await svc.adminCategories()).data[0]).toMatchObject({ slug: "calendars", isActive: false, sortOrder: 5, templateCount: 0 });

    await prisma.template.create({
      data: { slug: "cal", title: "Cal", description: "d", categoryId: c.id, width: 210, height: 297, unit: "MM", sizeLabel: "A4", orientation: "PORTRAIT", previewUrl: "/p.svg", tags: [] },
    });
    await expect(svc.deleteCategory(c.id)).rejects.toBeInstanceOf(ConflictException);
  });
});
