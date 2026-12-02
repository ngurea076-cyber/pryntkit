import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { AuditService } from "../audit/audit.service.js";
import { cardSelect, published, toCard } from "../catalog/catalog.service.js";
import { PRISMA } from "../prisma/prisma.service.js";

export const bundleBody = z.object({
  slug: z.string().regex(/^[a-z0-9-]{3,80}$/),
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(10).max(2000),
  coverUrl: z.string().max(2048).refine((v) => v.startsWith("/") || v.startsWith("https://")).nullish(),
  priceCents: z.number().int().min(100),
  accessDays: z.number().int().min(1).max(365).default(7),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("DRAFT"),
  templateIds: z.array(z.uuid()).min(2).max(50),
});
export const bundlePatch = bundleBody.partial();

@Injectable()
export class BundlesService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  private summarize(b: {
    id: string;
    slug: string;
    title: string;
    description: string;
    coverUrl: string | null;
    priceCents: number;
    accessDays: number;
    items: { template: Parameters<typeof toCard>[0] }[];
  }) {
    const templates = b.items.map((i) => toCard(i.template));
    const originalPriceCents = templates.reduce((sum, t) => sum + t.priceCents, 0);
    return {
      id: b.id,
      slug: b.slug,
      title: b.title,
      description: b.description,
      coverUrl: b.coverUrl ?? templates[0]?.thumbnailUrl ?? null,
      priceCents: b.priceCents,
      originalPriceCents,
      savingsCents: Math.max(0, originalPriceCents - b.priceCents),
      accessDays: b.accessDays,
      templates,
    };
  }

  private readonly include = {
    items: { where: { template: published }, orderBy: { position: "asc" as const }, select: { template: { select: cardSelect } } },
  };

  async list() {
    const rows = await this.prisma.templateBundle.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { createdAt: "desc" },
      include: this.include,
    });
    return { data: rows.filter((b) => b.items.length > 0).map((b) => this.summarize(b)) };
  }

  async get(slug: string) {
    const b = await this.prisma.templateBundle.findFirst({ where: { slug, status: "PUBLISHED" }, include: this.include });
    if (!b || b.items.length === 0) throw new NotFoundException("Bundle not found");
    return this.summarize(b);
  }

  async adminList() {
    const rows = await this.prisma.templateBundle.findMany({ orderBy: { createdAt: "desc" }, include: this.include });
    return { data: rows.map((b) => ({ ...this.summarize(b), status: b.status })) };
  }

  private async checkTemplates(ids: string[]) {
    const unique = [...new Set(ids)];
    const found = await this.prisma.template.count({ where: { id: { in: unique }, status: "PUBLISHED", ownerId: null } });
    if (found !== unique.length) throw new BadRequestException("Every bundle template must exist and be published");
    return unique;
  }

  async create(actorId: string, input: z.infer<typeof bundleBody>) {
    const ids = await this.checkTemplates(input.templateIds);
    try {
      const created = await this.prisma.templateBundle.create({
        data: {
          slug: input.slug,
          title: input.title,
          description: input.description,
          coverUrl: input.coverUrl ?? null,
          priceCents: input.priceCents,
          accessDays: input.accessDays,
          status: input.status,
          items: { create: ids.map((templateId, position) => ({ templateId, position })) },
        },
        select: { id: true },
      });
      await this.audit.record({ actorId, action: "bundle.create", resourceType: "bundle", resourceId: created.id, metadata: { slug: input.slug } });
      return created;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("A bundle with that slug already exists");
      throw e;
    }
  }

  async update(actorId: string, id: string, input: z.infer<typeof bundlePatch>) {
    const existing = await this.prisma.templateBundle.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("Bundle not found");
    const ids = input.templateIds ? await this.checkTemplates(input.templateIds) : null;
    await this.prisma.$transaction(async (tx) => {
      const { templateIds: _ignored, ...fields } = input;
      await tx.templateBundle.update({ where: { id }, data: fields });
      if (ids) {
        await tx.templateBundleItem.deleteMany({ where: { bundleId: id } });
        await tx.templateBundleItem.createMany({ data: ids.map((templateId, position) => ({ bundleId: id, templateId, position })) });
      }
      await this.audit.record({ actorId, action: "bundle.update", resourceType: "bundle", resourceId: id, metadata: { fields: Object.keys(input) } }, tx);
    });
    return { id };
  }
}
