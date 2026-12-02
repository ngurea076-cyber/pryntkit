import { randomBytes } from "node:crypto";
import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UnprocessableEntityException,
  UploadedFile,
  UseInterceptors, UseGuards } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { applyFields, defaultValues, designDocument, templateFields } from "@pryntkit/design-schema";
import type { PrismaClient } from "@pryntkit/db";
import { renderSvg } from "@pryntkit/renderer";
import { memoryStorage } from "multer";
import { z } from "zod";
import { TemplateAssetsService } from "../admin/assets/template-assets.controller.js";
import { BuilderService, draftBody, SIZE_PRESETS, type SizePreset } from "../admin/builder/builder.controller.js";
import { CurrentUser } from "../auth/auth.decorators.js";
import { CreatorGuard } from "../auth/creator.guard.js";
import type { AuthenticatedRequest, RequestUser } from "../auth/auth.types.js";
import { slugify } from "../catalog/slugs.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { MAX_UPLOAD_BYTES } from "../uploads/uploads.service.js";

export const MAX_TEMPLATES_PER_ORGANIZER = 50;

export const createOwnTemplateBody = z.object({
  title: z.string().trim().min(3).max(120),
  size: z.enum(Object.keys(SIZE_PRESETS) as [SizePreset, ...SizePreset[]]).default("INSTAGRAM_POST"),
  pages: z.number().int().min(1).max(4).default(1),
});

/**
 * Event organizers' own poster templates. They are built with the same builder as marketplace
 * templates, but belong to the organizer: only usable in their own campaigns, never listed in
 * the marketplace, and invisible to other organizers.
 */
@Injectable()
export class OrganizerTemplatesService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly builder: BuilderService,
    private readonly assets: TemplateAssetsService,
  ) {}

  sizes() {
    return { data: Object.entries(SIZE_PRESETS).map(([key, s]) => ({ key, ...s })) };
  }

  async list(owner: string) {
    const rows = await this.prisma.template.findMany({
      where: { ownerId: owner, status: { not: "ARCHIVED" } },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        sizeLabel: true,
        status: true,
        updatedAt: true,
        draftDocument: true,
        draftFields: true,
        currentVersion: { select: { version: true, document: true, fields: true } },
        _count: { select: { eventCampaigns: true } },
      },
    });
    return {
      data: await Promise.all(
        rows.map(async ({ draftDocument, draftFields, currentVersion, _count, ...t }) => {
          let previewSvg: string | null = null;
          const doc = designDocument.safeParse(draftDocument ?? currentVersion?.document);
          const fields = templateFields.safeParse(draftFields ?? currentVersion?.fields ?? []);
          if (doc.success && fields.success) {
            const resolver = TemplateAssetsService.resolverWith(await this.assets.embedMap([doc.data], "thumb"));
            previewSvg = renderSvg(applyFields(doc.data, fields.data, defaultValues(fields.data)), { imageResolver: resolver });
          }
          return { ...t, publishedVersion: currentVersion?.version ?? null, campaigns: _count.eventCampaigns, previewSvg };
        }),
      ),
    };
  }

  async create(owner: string, input: z.infer<typeof createOwnTemplateBody>, req: AuthenticatedRequest) {
    if ((await this.prisma.template.count({ where: { ownerId: owner, status: { not: "ARCHIVED" } } })) >= MAX_TEMPLATES_PER_ORGANIZER) {
      throw new ConflictException(`You can keep up to ${MAX_TEMPLATES_PER_ORGANIZER} poster templates. Archive some to create more.`);
    }
    // Private templates aren't in the catalog, but every template needs a category.
    const category = await this.prisma.category.findFirst({ orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }], select: { id: true } });
    if (!category) throw new UnprocessableEntityException("Templates can't be created yet. Please contact support.");
    const slug = `${slugify(input.title).slice(0, 50) || "poster"}-${randomBytes(4).toString("hex")}`;
    return this.builder.create(
      owner,
      { title: input.title, slug, categoryId: category.id, size: input.size, pages: input.pages, description: "Event poster template (private to its organizer)." },
      req,
      owner,
    );
  }

  /** Archive (not delete): campaigns and posters made from it keep working. */
  async archive(owner: string, id: string) {
    const t = await this.prisma.template.findFirst({ where: { id, ownerId: owner }, select: { id: true } });
    if (!t) throw new NotFoundException("Template not found");
    const running = await this.prisma.eventCampaign.count({ where: { templateId: id, status: { in: ["DRAFT", "ACTIVE", "PAUSED"] } } });
    if (running) throw new ConflictException(`This template is used by ${running} open campaign${running === 1 ? "" : "s"}. End them first.`);
    await this.prisma.template.update({ where: { id }, data: { status: "ARCHIVED" } });
    return { archived: true };
  }
}

const uuid = new ParseUUIDPipe();

@Controller("organizer")
@UseGuards(CreatorGuard)
export class OrganizerTemplatesController {
  constructor(
    private readonly templates: OrganizerTemplatesService,
    private readonly builder: BuilderService,
    private readonly assets: TemplateAssetsService,
  ) {}

  @Get("builder/sizes")
  sizes() {
    return this.templates.sizes();
  }

  @Get("my-templates")
  list(@CurrentUser() u: RequestUser) {
    return this.templates.list(u.id);
  }

  @Post("my-templates")
  create(@CurrentUser() u: RequestUser, @Body(new ZodPipe(createOwnTemplateBody)) b: z.infer<typeof createOwnTemplateBody>, @Req() req: AuthenticatedRequest) {
    return this.templates.create(u.id, b, req);
  }

  @Get("my-templates/:id/builder")
  load(@CurrentUser() u: RequestUser, @Param("id", uuid) id: string) {
    return this.builder.load(id, u.id);
  }

  @Put("my-templates/:id/draft")
  async draft(@CurrentUser() u: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(draftBody)) b: z.infer<typeof draftBody>) {
    const { actorId: _a, ...result } = await this.builder.saveDraft(u.id, id, b, u.id);
    return result;
  }

  @Post("my-templates/:id/publish")
  publish(@CurrentUser() u: RequestUser, @Param("id", uuid) id: string, @Req() req: AuthenticatedRequest) {
    return this.builder.publish(u.id, id, req, u.id);
  }

  @Post("my-templates/:id/archive")
  @HttpCode(200)
  archive(@CurrentUser() u: RequestUser, @Param("id", uuid) id: string) {
    return this.templates.archive(u.id, id);
  }

  @Get("template-assets")
  assetList(@CurrentUser() u: RequestUser) {
    return this.assets.list(u.id);
  }

  @Post("template-assets")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 } }))
  upload(@CurrentUser() u: RequestUser, @UploadedFile() file: Express.Multer.File | undefined, @Req() req: AuthenticatedRequest) {
    return this.assets.create(u.id, file, req, u.id);
  }

  @Delete("template-assets/:id")
  removeAsset(@CurrentUser() u: RequestUser, @Param("id", uuid) id: string, @Req() req: AuthenticatedRequest) {
    return this.assets.remove(u.id, id, req, u.id);
  }
}
