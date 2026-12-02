import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { AuditService } from "../audit/audit.service.js";
import { CurrentUser, Public, RequirePermissions } from "../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../auth/auth.types.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { PRISMA } from "../prisma/prisma.service.js";

export const PLACEMENTS = ["ANNOUNCEMENT_BAR", "HOME_PROMO", "TEMPLATES_TOP"] as const;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #0b4fd9");
/** Links stay on this site or go to https pages — never javascript:/data: URLs. */
const safeHref = z
  .string()
  .trim()
  .max(500)
  .refine((v) => (v.startsWith("/") && !v.startsWith("//")) || v.startsWith("https://"), "Use a site path like /templates or an https:// link");

export const bannerBody = z
  .object({
    placement: z.enum(PLACEMENTS),
    title: z.string().trim().min(2).max(120),
    body: z.string().trim().max(300).nullish(),
    ctaLabel: z.string().trim().max(40).nullish(),
    ctaHref: safeHref.nullish(),
    backgroundColor: hex.default("#171a20"),
    textColor: hex.default("#ffffff"),
    imageUrl: safeHref.nullish(),
    startsAt: z.coerce.date().nullish(),
    endsAt: z.coerce.date().nullish(),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(1000).default(0),
  })
  .refine((b) => !b.startsAt || !b.endsAt || b.endsAt > b.startsAt, { path: ["endsAt"], message: "End must be after start" })
  .refine((b) => !b.ctaLabel === !b.ctaHref, { path: ["ctaHref"], message: "Add both a button label and a link, or neither" });

const publicQuery = z.object({ placement: z.enum(PLACEMENTS) });

@Injectable()
export class BannersService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  async active(placement: (typeof PLACEMENTS)[number], now = new Date()) {
    const rows = await this.prisma.siteBanner.findMany({
      where: {
        placement,
        isActive: true,
        AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      take: 5,
      select: { id: true, title: true, body: true, ctaLabel: true, ctaHref: true, backgroundColor: true, textColor: true, imageUrl: true },
    });
    return { data: rows };
  }

  list() {
    return this.prisma.siteBanner.findMany({ orderBy: [{ placement: "asc" }, { sortOrder: "asc" }, { createdAt: "desc" }] }).then((data) => ({ data }));
  }

  async create(actorId: string, input: z.infer<typeof bannerBody>, req: AuthenticatedRequest) {
    const row = await this.prisma.siteBanner.create({ data: input });
    await this.audit.record({ actorId, action: "banner.create", resourceType: "banner", resourceId: row.id, metadata: { placement: row.placement, title: row.title }, request: req });
    return row;
  }

  async update(actorId: string, id: string, input: z.infer<typeof bannerBody>, req: AuthenticatedRequest) {
    if (!(await this.prisma.siteBanner.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException("Banner not found");
    const row = await this.prisma.siteBanner.update({ where: { id }, data: input });
    await this.audit.record({ actorId, action: "banner.update", resourceType: "banner", resourceId: id, request: req });
    return row;
  }

  async remove(actorId: string, id: string, req: AuthenticatedRequest) {
    if (!(await this.prisma.siteBanner.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException("Banner not found");
    await this.prisma.siteBanner.delete({ where: { id } });
    await this.audit.record({ actorId, action: "banner.delete", resourceType: "banner", resourceId: id, request: req });
    return { deleted: true };
  }
}

@Controller()
export class BannersController {
  constructor(private readonly banners: BannersService) {}

  @Public()
  @Get("banners")
  @Header("Cache-Control", "public, max-age=30")
  active(@Query(new ZodPipe(publicQuery)) q: z.infer<typeof publicQuery>) {
    return this.banners.active(q.placement);
  }

  @Get("admin/banners")
  @RequirePermissions({ campaign: ["read"] })
  list() {
    return this.banners.list();
  }

  @Post("admin/banners")
  @RequirePermissions({ campaign: ["manage"] })
  create(@CurrentUser() u: RequestUser, @Body(new ZodPipe(bannerBody)) b: z.infer<typeof bannerBody>, @Req() req: AuthenticatedRequest) {
    return this.banners.create(u.id, b, req);
  }

  @Patch("admin/banners/:id")
  @RequirePermissions({ campaign: ["manage"] })
  update(
    @CurrentUser() u: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(bannerBody)) b: z.infer<typeof bannerBody>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.banners.update(u.id, id, b, req);
  }

  @Delete("admin/banners/:id")
  @RequirePermissions({ campaign: ["manage"] })
  remove(@CurrentUser() u: RequestUser, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest) {
    return this.banners.remove(u.id, id, req);
  }
}

@Module({ controllers: [BannersController], providers: [BannersService] })
export class BannersModule {}
