import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { designDocument, templateFields } from "@pryntkit/design-schema";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { listingImage } from "../admin/assets/template-thumbnail.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { redirectedSlug } from "./slugs.js";
import type { ListTemplatesQuery } from "./catalog.schemas.js";

export const cardSelect = {
  id: true,
  slug: true,
  title: true,
  access: true,
  priceCents: true,
  currency: true,
  sizeLabel: true,
  orientation: true,
  pageCount: true,
  previewUrl: true,
  thumbnailKey: true,
  width: true,
  height: true,
  unit: true,
  category: { select: { slug: true, name: true } },
} satisfies Prisma.TemplateSelect;

type CardRow = Prisma.TemplateGetPayload<{ select: typeof cardSelect }>;

/** Public card shape. Decimals become numbers; enums become lowercase strings. */
export function toCard(row: CardRow) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    access: row.access === "FREE" ? ("free" as const) : ("premium" as const),
    priceCents: row.priceCents,
    currency: row.currency,
    sizeLabel: row.sizeLabel,
    orientation: row.orientation.toLowerCase() as "portrait" | "landscape" | "square",
    pageCount: row.pageCount,
    previewUrl: row.previewUrl,
    // Square uploaded thumbnail for listings; falls back to the design preview.
    thumbnailUrl: listingImage(row),
    dimensions: { width: Number(row.width), height: Number(row.height), unit: row.unit.toLowerCase() as "mm" | "px" },
    category: row.category,
  };
}
export type TemplateCard = ReturnType<typeof toCard>;

/** Marketplace templates. Organizer-owned (private) templates are never part of the catalog. */
/** Marketplace templates: published, not an organizer's, not private (invite-only), in an active category. */
export const published = { status: "PUBLISHED", ownerId: null, isPrivate: false, category: { isActive: true } } satisfies Prisma.TemplateWhereInput;
/** Published templates including private ones (callers must check the invitation). */
export const publishedOrPrivate = { status: "PUBLISHED", ownerId: null, category: { isActive: true } } satisfies Prisma.TemplateWhereInput;

export function buildTemplateWhere(query: ListTemplatesQuery): Prisma.TemplateWhereInput {
  const and: Prisma.TemplateWhereInput[] = [published];
  if (query.q) {
    const term = query.q;
    and.push({
      OR: [
        { title: { contains: term, mode: "insensitive" } },
        { description: { contains: term, mode: "insensitive" } },
        { tags: { has: term.toLowerCase() } },
        { category: { name: { contains: term, mode: "insensitive" } } },
      ],
    });
  }
  if (query.category) and.push({ category: { slug: query.category } });
  if (query.access) and.push({ access: query.access === "free" ? "FREE" : "PREMIUM" });
  if (query.orientation) and.push({ orientation: query.orientation.toUpperCase() as "PORTRAIT" | "LANDSCAPE" | "SQUARE" });
  if (query.size) and.push({ sizeLabel: query.size });
  // Price filters are in whole KES; stored in cents.
  if (query.minPrice !== undefined) and.push({ priceCents: { gte: query.minPrice * 100 } });
  if (query.maxPrice !== undefined) and.push({ priceCents: { lte: query.maxPrice * 100 } });
  return { AND: and };
}

export function buildTemplateOrder(sort: ListTemplatesQuery["sort"]): Prisma.TemplateOrderByWithRelationInput[] {
  switch (sort) {
    case "newest":
      return [{ publishedAt: "desc" }, { id: "asc" }];
    case "price_asc":
      return [{ priceCents: "asc" }, { publishedAt: "desc" }, { id: "asc" }];
    case "price_desc":
      return [{ priceCents: "desc" }, { publishedAt: "desc" }, { id: "asc" }];
    default:
      // Featured first (by rank), then newest.
      return [{ featuredRank: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }, { id: "asc" }];
  }
}

@Injectable()
export class CatalogService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async categories() {
    const rows = await this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        slug: true,
        name: true,
        description: true,
        _count: { select: { templates: { where: { status: "PUBLISHED", ownerId: null } } } },
        // Most prominent published template supplies the category thumbnail.
        templates: {
          where: { status: "PUBLISHED", ownerId: null },
          orderBy: [{ featuredRank: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }],
          take: 1,
          select: { id: true, previewUrl: true, thumbnailKey: true },
        },
      },
    });
    return rows.map((c) => ({
      slug: c.slug,
      name: c.name,
      description: c.description,
      templateCount: c._count.templates,
      coverUrl: c.templates[0] ? listingImage(c.templates[0]) : null,
    }));
  }

  async list(query: ListTemplatesQuery) {
    const where = buildTemplateWhere(query);
    // Size facet ignores the current size selection so users can switch between sizes.
    const facetWhere = buildTemplateWhere({ ...query, size: undefined });

    const [total, rows, sizes] = await this.prisma.$transaction([
      this.prisma.template.count({ where }),
      this.prisma.template.findMany({
        where,
        orderBy: buildTemplateOrder(query.sort),
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: cardSelect,
      }),
      this.prisma.template.groupBy({
        by: ["sizeLabel"],
        where: facetWhere,
        orderBy: { sizeLabel: "asc" },
        _count: { _all: true },
      }),
    ]);

    return {
      data: rows.map(toCard),
      facets: {
        sizes: sizes.map((s) => ({
          value: s.sizeLabel,
          count: typeof s._count === "object" && s._count ? (s._count._all ?? 0) : 0,
        })),
      },
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
    };
  }

  async featured(limit: number) {
    const rows = await this.prisma.template.findMany({
      where: { ...published, isFeatured: true },
      orderBy: [{ featuredRank: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }],
      take: limit,
      select: cardSelect,
    });
    return { data: rows.map(toCard) };
  }

  async suggestions(q: string) {
    const rows = await this.prisma.template.findMany({
      where: { ...published, title: { contains: q, mode: "insensitive" } },
      orderBy: [{ featuredRank: { sort: "asc", nulls: "last" } }, { title: "asc" }],
      take: 6,
      select: { slug: true, title: true, category: { select: { name: true } } },
    });
    return { data: rows.map((r) => ({ slug: r.slug, title: r.title, category: r.category.name })) };
  }

  async detail(slug: string) {
    const find = (s: string) =>
      this.prisma.template.findFirst({
        where: { ...published, slug: s },
        select: { ...cardSelect, description: true, tags: true, publishedAt: true, categoryId: true, currentVersionId: true },
      });
    let row = await find(slug);
    if (!row) {
      // Renamed templates: old URLs resolve to the current slug (the web page then redirects permanently).
      const moved = await redirectedSlug(this.prisma, slug);
      if (moved && moved !== slug) row = await find(moved);
    }
    if (!row) throw new NotFoundException("Template not found");

    const related = await this.prisma.template.findMany({
      where: { ...published, categoryId: row.categoryId, NOT: { id: row.id } },
      orderBy: [{ featuredRank: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }],
      take: 4,
      select: cardSelect,
    });

    return {
      ...toCard(row),
      description: row.description,
      tags: row.tags,
      /** Whether the template has a published editable design (can be customized online). */
      customizable: row.currentVersionId !== null,
      publishedAt: row.publishedAt,
      related: related.map(toCard),
    };
  }

  /**
   * Public editor payload for guests: free templates only. Premium documents are only served
   * through the design of a user with paid access.
   */
  async editor(slug: string) {
    const row = await this.prisma.template.findFirst({
      where: { ...published, slug },
      select: {
        id: true,
        slug: true,
        title: true,
        access: true,
        sizeLabel: true,
        currentVersion: { select: { document: true, fields: true } },
      },
    });
    if (!row?.currentVersion) throw new NotFoundException("This template can't be customized yet");
    if (row.access !== "FREE") {
      throw new ForbiddenException({ message: "Purchase this template to customize it", code: "PURCHASE_REQUIRED" });
    }
    return {
      template: { id: row.id, slug: row.slug, title: row.title, access: "free" as const, sizeLabel: row.sizeLabel },
      document: designDocument.parse(row.currentVersion.document),
      fields: templateFields.parse(row.currentVersion.fields),
    };
  }
}
