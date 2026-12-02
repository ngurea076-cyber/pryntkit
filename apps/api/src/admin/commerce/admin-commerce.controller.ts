import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
} from "@nestjs/common";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { AuditService } from "../../audit/audit.service.js";
import { CurrentUser, RequirePermissions } from "../../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../../auth/auth.types.js";
import { ZodPipe } from "../../common/zod-validation.pipe.js";
import { PRISMA } from "../../prisma/prisma.service.js";
import { thumbnailPath } from "../assets/template-thumbnail.js";
import { templateSlug } from "../../catalog/slugs.js";

export const ordersQuery = z.object({
  status: z.enum(["PENDING", "PAID", "FAILED", "CANCELLED", "REFUNDED"]).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export const templatesQuery = z.object({
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export const templatePatch = z
  .object({
    title: z.string().trim().min(3).max(120),
    /** Changing the URL keeps the old one as a permanent redirect (links and search results keep working). */
    slug: templateSlug,
    description: z.string().trim().min(10).max(2000),
    access: z.enum(["FREE", "PREMIUM"]),
    priceCents: z.number().int().min(0).max(100_000_000),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
    isFeatured: z.boolean(),
    /** Invite-only: hidden from the marketplace, opened through email invitations. */
    isPrivate: z.boolean(),
    featuredRank: z.number().int().min(1).max(1000).nullable(),
    categoryId: z.uuid(),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(20),
  })
  .partial();

const PAGE_SIZE = 25;

@Injectable()
export class AdminCommerceService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  async overview() {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [revenue, paidOrders, pending, designs, newMessages, published] = await Promise.all([
      this.prisma.order.aggregate({ where: { status: "PAID", paidAt: { gte: since } }, _sum: { totalCents: true } }),
      this.prisma.order.count({ where: { status: "PAID", paidAt: { gte: since } } }),
      this.prisma.order.count({ where: { status: "PENDING", createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
      this.prisma.design.count({ where: { createdAt: { gte: since } } }),
      this.prisma.contactMessage.count({ where: { status: "NEW" } }),
      this.prisma.template.count({ where: { status: "PUBLISHED", ownerId: null } }),
    ]);
    return {
      revenue30dCents: revenue._sum.totalCents ?? 0,
      paidOrders30d: paidOrders,
      pendingCheckouts24h: pending,
      designs30d: designs,
      newContactMessages: newMessages,
      publishedTemplates: published,
    };
  }

  async orders(query: z.infer<typeof ordersQuery>) {
    const where: Prisma.OrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { user: { email: { contains: query.q, mode: "insensitive" } } },
              { payments: { some: { reference: { contains: query.q } } } },
              { items: { some: { description: { contains: query.q, mode: "insensitive" } } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          kind: true,
          status: true,
          totalCents: true,
          currency: true,
          createdAt: true,
          paidAt: true,
          user: { select: { name: true, email: true } },
          items: { select: { description: true } },
          payments: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { reference: true, status: true, channel: true, feesCents: true, failureReason: true },
          },
        },
      }),
    ]);
    return {
      data: rows.map(({ payments, ...o }) => ({ ...o, payment: payments[0] ?? null })),
      pagination: { page: query.page, pageSize: PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) },
    };
  }

  async templates(query: z.infer<typeof templatesQuery>) {
    const where: Prisma.TemplateWhereInput = {
      // Marketplace templates only; organizers' private poster templates are theirs.
      ownerId: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q ? { OR: [{ title: { contains: query.q, mode: "insensitive" } }, { slug: { contains: query.q } }] } : {}),
    };
    const [total, rows, categories] = await this.prisma.$transaction([
      this.prisma.template.count({ where }),
      this.prisma.template.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }],
        skip: (query.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          status: true,
          access: true,
          priceCents: true,
          isFeatured: true,
          featuredRank: true,
          isPrivate: true,
          previewUrl: true,
          thumbnailKey: true,
          sizeLabel: true,
          tags: true,
          categoryId: true,
          viewCount: true,
          updatedAt: true,
          _count: { select: { designs: true, entitlements: true } },
        },
      }),
      this.prisma.category.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    ]);
    return {
      data: rows.map(({ thumbnailKey, ...r }) => ({ ...r, thumbnailUrl: thumbnailKey ? thumbnailPath(r.id, thumbnailKey) : null })),
      categories,
      pagination: { page: query.page, pageSize: PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) },
    };
  }

  async updateTemplate(actorId: string, id: string, input: z.infer<typeof templatePatch>, req: AuthenticatedRequest) {
    const current = await this.prisma.template.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Template not found");

    const access = input.access ?? current.access;
    let priceCents = input.priceCents ?? current.priceCents;
    if (access === "FREE") priceCents = 0;
    if (access === "PREMIUM" && priceCents <= 0) throw new BadRequestException("Premium templates need a price above 0");
    const status = input.status ?? current.status;
    if (status === "PUBLISHED" && !current.currentVersionId) {
      throw new BadRequestException("This template has no editable design yet, so it can't be published");
    }
    const isPrivate = input.isPrivate ?? current.isPrivate;
    // Private templates are invite-only, so they can't be featured in the marketplace.
    const isFeatured = isPrivate ? false : (input.isFeatured ?? current.isFeatured);

    const data: Prisma.TemplateUpdateInput = {
      ...(input.title ? { title: input.title } : {}),
      ...(input.description ? { description: input.description } : {}),
      ...(input.categoryId ? { category: { connect: { id: input.categoryId } } } : {}),
      ...(input.tags ? { tags: [...new Set(input.tags)] } : {}),
      access,
      priceCents,
      status,
      isFeatured,
      isPrivate,
      featuredRank: isFeatured ? (input.featuredRank !== undefined ? input.featuredRank : current.featuredRank) : null,
      ...(status === "PUBLISHED" && !current.publishedAt ? { publishedAt: new Date() } : {}),
    };

    const newSlug = input.slug && input.slug !== current.slug ? input.slug : null;
    if (newSlug) {
      const [taken, reserved] = await Promise.all([
        this.prisma.template.findUnique({ where: { slug: newSlug }, select: { id: true } }),
        this.prisma.templateSlugRedirect.findUnique({ where: { slug: newSlug }, select: { templateId: true } }),
      ]);
      if (taken || (reserved && reserved.templateId !== id)) throw new ConflictException("Another template already uses (or used) that URL");
      data.slug = newSlug;
      // Preview image paths contain the slug.
      data.previewUrl = current.previewUrl.replace(`/templates/${current.slug}/`, `/templates/${newSlug}/`);
    }

    return this.prisma.$transaction(async (tx) => {
      if (newSlug) {
        // Taking back one of this template's own former URLs: it stops being a redirect.
        await tx.templateSlugRedirect.deleteMany({ where: { slug: newSlug, templateId: id } });
        await tx.templateSlugRedirect.upsert({
          where: { slug: current.slug },
          create: { slug: current.slug, templateId: id },
          update: { templateId: id },
        });
      }
      const updated = await tx.template.update({ where: { id }, data, select: { id: true, slug: true, status: true, priceCents: true, access: true } });
      await this.audit.record(
        {
          actorId,
          action: "template.update",
          resourceType: "template",
          resourceId: id,
          metadata: {
            changed: Object.keys(input),
            ...(newSlug ? { slugBefore: current.slug, slugAfter: newSlug } : {}),
            ...(priceCents !== current.priceCents ? { priceBefore: current.priceCents, priceAfter: priceCents } : {}),
            ...(status !== current.status ? { statusBefore: current.status, statusAfter: status } : {}),
          },
          request: req,
        },
        tx,
      );
      return updated;
    });
  }
}

@Controller("admin")
export class AdminCommerceController {
  constructor(private readonly svc: AdminCommerceService) {}

  @Get("overview")
  @RequirePermissions({ analytics: ["read"] })
  overview() {
    return this.svc.overview();
  }

  @Get("orders")
  @RequirePermissions({ order: ["read"] })
  orders(@Query(new ZodPipe(ordersQuery)) query: z.infer<typeof ordersQuery>) {
    return this.svc.orders(query);
  }

  @Get("templates")
  @RequirePermissions({ template: ["read"] })
  templates(@Query(new ZodPipe(templatesQuery)) query: z.infer<typeof templatesQuery>) {
    return this.svc.templates(query);
  }

  @Patch("templates/:id")
  @RequirePermissions({ template: ["update"] })
  updateTemplate(
    @CurrentUser() user: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(templatePatch)) body: z.infer<typeof templatePatch>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.svc.updateTemplate(user.id, id, body, req);
  }
}

@Module({ controllers: [AdminCommerceController], providers: [AdminCommerceService] })
export class AdminCommerceModule {}
