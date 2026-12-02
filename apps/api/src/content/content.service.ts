import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { hasPermission } from "@pryntkit/auth/permissions";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { PRISMA } from "../prisma/prisma.service.js";
import { isSettingKey, SETTINGS, type SettingKey } from "./settings.schemas.js";

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes").min(2).max(100);
const coverUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => (v.startsWith("/") ? !v.startsWith("//") : /^https:\/\//.test(v)), "Use a site path or an https:// link")
  .nullable();

export const blogBody = z.object({
  title: z.string().trim().min(3).max(160),
  slug,
  excerpt: z.string().trim().min(10).max(400),
  category: z.string().trim().min(2).max(40),
  coverUrl: coverUrl.default(null),
  body: z.string().trim().min(20).max(50_000),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
  /** Optional backdating (ISO date-time); defaults to the first publish time. */
  publishedAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export const blogPatch = blogBody.partial();
export const blogListQuery = z.object({ category: z.string().trim().max(40).optional() });

export const categoryBody = z.object({
  name: z.string().trim().min(2).max(60),
  slug,
  description: z.string().trim().max(300).nullable().default(null),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  isActive: z.boolean().default(true),
});
export const categoryPatch = categoryBody.partial();

const blogSelect = { id: true, slug: true, title: true, excerpt: true, category: true, coverUrl: true, status: true, publishedAt: true, updatedAt: true } as const;

@Injectable()
export class ContentService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  // ── Settings ────────────────────────────────────────────────────

  async getSetting(key: string) {
    if (!isSettingKey(key)) throw new NotFoundException("Unknown setting");
    const row = await this.prisma.siteSetting.findUnique({ where: { key } });
    if (!row) return { key, value: SETTINGS[key].fallback, isDefault: true, updatedAt: null };
    // A stored value that no longer validates (e.g. after a schema change) falls back to the default.
    const parsed = SETTINGS[key].schema.safeParse(row.value);
    return parsed.success
      ? { key, value: parsed.data, isDefault: false, updatedAt: row.updatedAt }
      : { key, value: SETTINGS[key].fallback, isDefault: true, updatedAt: row.updatedAt };
  }

  /** Admin read: each setting has its own read permission (e.g. print managers read the price list). */
  async adminSetting(actor: { role: string }, key: string) {
    if (!isSettingKey(key)) throw new NotFoundException("Unknown setting");
    if (!hasPermission(actor.role, SETTINGS[key].readPermission)) throw new ForbiddenException();
    return this.getSetting(key);
  }

  async putSetting(actor: { id: string; role: string }, key: string, value: unknown) {
    if (!isSettingKey(key)) throw new NotFoundException("Unknown setting");
    const def = SETTINGS[key as SettingKey];
    if (!hasPermission(actor.role, def.permission)) throw new ForbiddenException();
    const parsed = def.schema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new BadRequestException(`${issue?.path.join(" › ") || "Value"}: ${issue?.message ?? "invalid"}`);
    }
    const json = parsed.data as Prisma.InputJsonValue;
    const row = await this.prisma.siteSetting.upsert({
      where: { key },
      create: { key, value: json, updatedById: actor.id },
      update: { value: json, updatedById: actor.id },
    });
    return { key, value: parsed.data, isDefault: false, updatedAt: row.updatedAt };
  }

  async resetSetting(actor: { role: string }, key: string) {
    if (!isSettingKey(key)) throw new NotFoundException("Unknown setting");
    if (!hasPermission(actor.role, SETTINGS[key].permission)) throw new ForbiddenException();
    await this.prisma.siteSetting.deleteMany({ where: { key } });
    return this.getSetting(key);
  }

  // ── Blog ────────────────────────────────────────────────────────

  async publishedPosts(category?: string) {
    const rows = await this.prisma.blogPost.findMany({
      where: { status: "PUBLISHED", publishedAt: { lte: new Date() }, ...(category ? { category: { equals: category, mode: "insensitive" } } : {}) },
      orderBy: { publishedAt: "desc" },
      select: blogSelect,
    });
    return { data: rows };
  }

  async publishedPost(slugValue: string) {
    const row = await this.prisma.blogPost.findFirst({ where: { slug: slugValue, status: "PUBLISHED", publishedAt: { lte: new Date() } } });
    if (!row) throw new NotFoundException("Article not found");
    return row;
  }

  async adminPosts() {
    return { data: await this.prisma.blogPost.findMany({ orderBy: [{ status: "asc" }, { updatedAt: "desc" }], select: blogSelect }) };
  }

  async adminPost(id: string) {
    const row = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Article not found");
    return row;
  }

  private publishDate(status: "DRAFT" | "PUBLISHED" | undefined, requested: string | null | undefined, current: Date | null) {
    if (requested) return new Date(requested);
    if (status === "PUBLISHED" && !current) return new Date();
    return current;
  }

  async createPost(input: z.infer<typeof blogBody>) {
    try {
      return await this.prisma.blogPost.create({
        data: { ...input, publishedAt: this.publishDate(input.status, input.publishedAt, null) },
      });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("Another article already uses this URL");
      throw e;
    }
  }

  async updatePost(id: string, input: z.infer<typeof blogPatch>) {
    const current = await this.adminPost(id);
    try {
      return await this.prisma.blogPost.update({
        where: { id },
        data: { ...input, publishedAt: this.publishDate(input.status ?? current.status, input.publishedAt, current.publishedAt) },
      });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("Another article already uses this URL");
      throw e;
    }
  }

  async deletePost(id: string) {
    await this.adminPost(id);
    await this.prisma.blogPost.delete({ where: { id } });
    return { deleted: true };
  }

  // ── Categories ──────────────────────────────────────────────────

  async adminCategories() {
    const rows = await this.prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, description: true, sortOrder: true, isActive: true, _count: { select: { templates: true } } },
    });
    return { data: rows.map(({ _count, ...c }) => ({ ...c, templateCount: _count.templates })) };
  }

  async createCategory(input: z.infer<typeof categoryBody>) {
    try {
      return await this.prisma.category.create({ data: input });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("Another category already uses this URL");
      throw e;
    }
  }

  async updateCategory(id: string, input: z.infer<typeof categoryPatch>) {
    if (!(await this.prisma.category.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException("Category not found");
    try {
      return await this.prisma.category.update({ where: { id }, data: input });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("Another category already uses this URL");
      throw e;
    }
  }

  async deleteCategory(id: string) {
    const c = await this.prisma.category.findUnique({ where: { id }, select: { _count: { select: { templates: true } } } });
    if (!c) throw new NotFoundException("Category not found");
    if (c._count.templates > 0) throw new ConflictException("Move or delete this category's templates first, or hide the category instead");
    await this.prisma.category.delete({ where: { id } });
    return { deleted: true };
  }
}
