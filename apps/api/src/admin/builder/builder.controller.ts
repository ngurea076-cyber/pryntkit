import { createHash } from "node:crypto";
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
  Post,
  Put,
  Req,
  Res,
} from "@nestjs/common";
import {
  applyFields,
  checkFieldTargets,
  defaultValues,
  designDocument,
  type DesignDocument,
  templateFields,
} from "@pryntkit/design-schema";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { renderSvg } from "@pryntkit/renderer";
import { exportJpg } from "@pryntkit/exporter";
import type { Response } from "express";
import { z } from "zod";
import { AuditService } from "../../audit/audit.service.js";
import { CurrentUser, Public, RequirePermissions } from "../../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../../auth/auth.types.js";
import { slugParam } from "../../catalog/catalog.schemas.js";
import { redirectedSlug, slugify, templateSlug } from "../../catalog/slugs.js";
import { ZodPipe } from "../../common/zod-validation.pipe.js";
import { PRISMA } from "../../prisma/prisma.service.js";
import { TemplateAssetsModule, TemplateAssetsService } from "../assets/template-assets.controller.js";

/** Common sizes offered when creating a template (physical size + label + orientation). */
export const SIZE_PRESETS = {
  A5: { width: 148, height: 210, unit: "mm", label: "A5" },
  A4: { width: 210, height: 297, unit: "mm", label: "A4" },
  A3: { width: 297, height: 420, unit: "mm", label: "A3" },
  A2: { width: 420, height: 594, unit: "mm", label: "A2" },
  A4_LANDSCAPE: { width: 297, height: 210, unit: "mm", label: "A4" },
  BUSINESS_CARD: { width: 85, height: 55, unit: "mm", label: "Business card" },
  INVITATION_5X7: { width: 127, height: 178, unit: "mm", label: "5 × 7 in" },
  DL_FLYER: { width: 99, height: 210, unit: "mm", label: "DL" },
  ROLLUP: { width: 850, height: 2000, unit: "mm", label: "Roll-up 850 × 2000 mm" },
  INSTAGRAM_POST: { width: 1080, height: 1080, unit: "px", label: "Instagram post" },
  INSTAGRAM_STORY: { width: 1080, height: 1920, unit: "px", label: "Instagram story" },
  FACEBOOK_POST: { width: 1200, height: 630, unit: "px", label: "Facebook post" },
} as const;
export type SizePreset = keyof typeof SIZE_PRESETS;


export const createTemplateBody = z
  .object({
  title: z.string().trim().min(3).max(120),
  /** SEO-friendly URL; defaults to the title (e.g. "Gala Night Poster" → /templates/gala-night-poster). */
  slug: templateSlug.optional(),
  categoryId: z.uuid(),
  size: z.enum(Object.keys(SIZE_PRESETS) as [SizePreset, ...SizePreset[]]),
  description: z.string().trim().min(10).max(2000).default("A professionally designed, print-ready template."),
  /** Multi-page templates: brochures, menus, booklets, programmes. */
  pages: z.number().int().min(1).max(32).default(1),
  })
  .transform((b, ctx) => {
    const slug = b.slug ?? slugify(b.title);
    if (!templateSlug.safeParse(slug).success) {
      ctx.addIssue({ code: "custom", path: ["slug"], message: "Enter a URL of at least 3 letters or numbers" });
      return z.NEVER;
    }
    return { ...b, slug };
  });

export const draftBody = z.object({ document: z.unknown(), fields: z.unknown() });

/** Canvas units: 600 across for portrait/square, 850 across for landscape; proportions match the paper. */
export function blankDocument(size: { width: number; height: number; unit: "mm" | "px" }, pages = 1): DesignDocument {
  const W = size.width > size.height ? 850 : 600;
  const H = Math.round(((W * size.height) / size.width) * 100) / 100;
  return designDocument.parse({
    schemaVersion: 1,
    canvas: { width: W, height: H },
    physical: size,
    bleed: size.unit === "mm" ? 3 : 0,
    pages: Array.from({ length: pages }, (_, i) => ({ id: `page-${i + 1}`, background: "#ffffff", elements: [] })),
  });
}

function hashContent(document: unknown, fields: unknown) {
  return createHash("sha256").update(JSON.stringify({ document, fields })).digest("hex");
}

/**
 * Hash of the schema-parsed content. JSONB storage reorders object keys, so raw stored JSON
 * must be normalised (parsed) before comparing with the hash taken at publish time.
 */
function canonicalHash(document: unknown, fields: unknown): string | null {
  const d = designDocument.safeParse(document);
  const f = templateFields.safeParse(fields);
  return d.success && f.success ? hashContent(d.data, f.data) : null;
}

function previewPath(slug: string, version: number) {
  return `/api/v1/templates/${slug}/preview.svg?v=${version}`;
}

@Injectable()
export class BuilderService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly assets: TemplateAssetsService,
  ) {}

  /**
   * Every method takes an owner scope: null = marketplace templates (staff), a user id = that
   * event organizer's private templates. A scope never reaches the other kind of template.
   */
  async create(actorId: string, input: z.infer<typeof createTemplateBody>, req: AuthenticatedRequest, owner: string | null = null) {
    const size = SIZE_PRESETS[input.size];
    const doc = blankDocument(size, input.pages);
    const orientation = size.width === size.height ? "SQUARE" : size.width > size.height ? "LANDSCAPE" : "PORTRAIT";
    if (await this.prisma.templateSlugRedirect.findUnique({ where: { slug: input.slug } })) {
      throw new ConflictException("That URL used to belong to another template. Choose a different one.");
    }
    try {
      const t = await this.prisma.template.create({
        data: {
          slug: input.slug,
          title: input.title,
          description: input.description,
          categoryId: input.categoryId,
          status: "DRAFT",
          access: "FREE",
          priceCents: 0,
          width: size.width,
          height: size.height,
          unit: size.unit === "mm" ? "MM" : "PX",
          sizeLabel: size.label,
          orientation,
          tags: [],
          pageCount: input.pages,
          previewUrl: previewPath(input.slug, 0),
          draftDocument: doc as Prisma.InputJsonValue,
          draftFields: [],
          draftUpdatedAt: new Date(),
          ownerId: owner,
        },
        select: { id: true, slug: true },
      });
      await this.audit.record({ actorId, action: "template.create", resourceType: "template", resourceId: t.id, metadata: { slug: t.slug, size: input.size }, request: req });
      return t;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("A template with that URL slug already exists");
      throw e;
    }
  }

  async load(id: string, owner: string | null = null) {
    const t = await this.prisma.template.findFirst({
      where: { id, ownerId: owner },
      select: {
        id: true, slug: true, title: true, status: true, access: true, priceCents: true, sizeLabel: true,
        draftDocument: true, draftFields: true, draftUpdatedAt: true,
        currentVersion: { select: { version: true, document: true, fields: true, contentHash: true, createdAt: true } },
      },
    });
    if (!t) throw new NotFoundException("Template not found");
    const document = t.draftDocument ?? t.currentVersion?.document;
    const fields = t.draftFields ?? t.currentVersion?.fields ?? [];
    if (!document) throw new BadRequestException("This template has no design yet");
    const { draftDocument: _d, draftFields: _f, currentVersion, ...meta } = t;
    return {
      template: meta,
      document,
      fields,
      publishedVersion: currentVersion?.version ?? null,
      publishedAt: currentVersion?.createdAt ?? null,
      hasUnpublishedChanges: !!t.draftDocument && (!currentVersion || canonicalHash(t.draftDocument, t.draftFields ?? []) !== currentVersion.contentHash),
    };
  }

  /** Saves work in progress. The document must be structurally valid; field problems are reported, not blocking. */
  async saveDraft(actorId: string, id: string, body: z.infer<typeof draftBody>, owner: string | null = null) {
    const doc = designDocument.safeParse(body.document);
    if (!doc.success) {
      throw new BadRequestException({ message: "The design has invalid values", issues: doc.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })) });
    }
    const fields = templateFields.safeParse(body.fields);
    if (!fields.success) {
      throw new BadRequestException({ message: "Some editable fields are invalid", issues: fields.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })) });
    }
    const exists = await this.prisma.template.findFirst({ where: { id, ownerId: owner }, select: { id: true } });
    if (!exists) throw new NotFoundException("Template not found");
    const saved = await this.prisma.template.update({
      where: { id },
      data: { draftDocument: doc.data as Prisma.InputJsonValue, draftFields: fields.data as Prisma.InputJsonValue, draftUpdatedAt: new Date() },
      select: { draftUpdatedAt: true },
    });
    return { savedAt: saved.draftUpdatedAt, problems: checkFieldTargets(doc.data, fields.data), actorId };
  }

  /** Publishes the draft as a new immutable version (existing customer designs keep their version). */
  async publish(actorId: string, id: string, req: AuthenticatedRequest, owner: string | null = null) {
    const t = await this.prisma.template.findFirst({
      where: { id, ownerId: owner },
      select: { id: true, slug: true, draftDocument: true, draftFields: true, currentVersion: { select: { contentHash: true, version: true } } },
    });
    if (!t) throw new NotFoundException("Template not found");
    if (!t.draftDocument) throw new BadRequestException("There are no unpublished changes");
    const document = designDocument.parse(t.draftDocument);
    const fields = templateFields.parse(t.draftFields ?? []);
    const problems = checkFieldTargets(document, fields);
    if (problems.length) throw new BadRequestException({ message: "Fix these before publishing", issues: problems.map((message) => ({ path: "fields", message })) });
    if (document.pages.every((p) => p.elements.length === 0)) throw new BadRequestException("Add some content before publishing");

    const contentHash = hashContent(document, fields);
    // Draft identical to the live version: nothing to publish (change detection compares content hashes).
    if (t.currentVersion?.contentHash === contentHash) return { version: t.currentVersion.version, unchanged: true };

    return this.prisma.$transaction(async (tx) => {
      const latest = await tx.templateVersion.aggregate({ where: { templateId: id }, _max: { version: true } });
      const version = (latest._max.version ?? 0) + 1;
      const v = await tx.templateVersion.create({
        data: { templateId: id, version, document: document as Prisma.InputJsonValue, fields: fields as Prisma.InputJsonValue, contentHash },
      });
      const current = await tx.template.findUniqueOrThrow({ where: { id }, select: { status: true, publishedAt: true } });
      await tx.template.update({
        where: { id },
        data: {
          currentVersionId: v.id,
          pageCount: document.pages.length,
          previewUrl: previewPath(t.slug, version),
          status: "PUBLISHED",
          publishedAt: current.publishedAt ?? new Date(),
          draftUpdatedAt: new Date(),
        },
      });
      await this.audit.record({ actorId, action: "template.publish", resourceType: "template", resourceId: id, metadata: { version }, request: req }, tx);
      return { version, unchanged: false };
    });
  }

  /** Public preview image of the published design with its default text. */
  async previewSvg(slug: string) {
    const { doc, resolver } = await this.previewDoc(slug);
    return renderSvg(doc, { imageResolver: resolver });
  }

  /**
   * JPEG version of the preview (longest side 1200 px) for link previews: WhatsApp, Facebook
   * and X ignore SVG share images.
   */
  async previewJpg(slug: string) {
    const { doc, resolver } = await this.previewDoc(slug);
    const longest = Math.max(doc.physical.width, doc.physical.height);
    const size = doc.physical.unit === "mm" ? { dpi: Math.round(1200 / (longest / 25.4)) } : { scale: 1200 / longest };
    return exportJpg(doc, { ...size, quality: 85, imageResolver: resolver }).data;
  }

  private async previewDoc(slug: string) {
    const find = (s: string) =>
      this.prisma.template.findFirst({
        where: { slug: s, status: "PUBLISHED", ownerId: null, isPrivate: false },
        select: { currentVersion: { select: { document: true, fields: true } } },
      });
    let t = await find(slug);
    if (!t?.currentVersion) {
      // Old preview URLs (from before a rename) keep working.
      const moved = await redirectedSlug(this.prisma, slug);
      if (moved && moved !== slug) t = await find(moved);
    }
    if (!t?.currentVersion) throw new NotFoundException("Preview not found");
    const document = designDocument.parse(t.currentVersion.document);
    const fields = templateFields.parse(t.currentVersion.fields);
    // Preview images are shown via <img>, so template artwork must be embedded.
    const assets = await this.assets.embedMap([document]);
    return { doc: applyFields(document, fields, defaultValues(fields)), resolver: TemplateAssetsService.resolverWith(assets) };
  }
}

@Controller()
export class BuilderController {
  constructor(private readonly builder: BuilderService) {}

  @Get("admin/builder/sizes")
  @RequirePermissions({ template: ["create"] })
  sizes() {
    return { data: Object.entries(SIZE_PRESETS).map(([key, s]) => ({ key, ...s })) };
  }

  @Post("admin/templates")
  @RequirePermissions({ template: ["create"] })
  create(@CurrentUser() u: RequestUser, @Body(new ZodPipe(createTemplateBody)) b: z.infer<typeof createTemplateBody>, @Req() req: AuthenticatedRequest) {
    return this.builder.create(u.id, b, req);
  }

  @Get("admin/templates/:id/builder")
  @RequirePermissions({ template: ["read"] })
  load(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.builder.load(id);
  }

  @Put("admin/templates/:id/draft")
  @RequirePermissions({ template: ["update"] })
  async saveDraft(@CurrentUser() u: RequestUser, @Param("id", new ParseUUIDPipe()) id: string, @Body(new ZodPipe(draftBody)) b: z.infer<typeof draftBody>) {
    const { actorId: _a, ...result } = await this.builder.saveDraft(u.id, id, b);
    return result;
  }

  @Post("admin/templates/:id/publish")
  @RequirePermissions({ template: ["publish"] })
  publish(@CurrentUser() u: RequestUser, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest) {
    return this.builder.publish(u.id, id, req);
  }

  @Public()
  @Get("templates/:slug/preview.svg")
  async preview(@Param("slug", new ZodPipe(slugParam)) slug: string, @Res() res: Response) {
    const svg = await this.builder.previewSvg(slug);
    res
      .status(200)
      .setHeader("Content-Type", "image/svg+xml; charset=utf-8")
      .setHeader("Cache-Control", "public, max-age=300")
      .setHeader("X-Content-Type-Options", "nosniff")
      .setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:")
      .send(svg);
  }

  @Public()
  @Get("templates/:slug/preview.jpg")
  async previewJpg(@Param("slug", new ZodPipe(slugParam)) slug: string, @Res() res: Response) {
    const jpg = await this.builder.previewJpg(slug);
    res
      .status(200)
      .setHeader("Content-Type", "image/jpeg")
      .setHeader("Cache-Control", "public, max-age=3600")
      .setHeader("X-Content-Type-Options", "nosniff")
      .send(jpg);
  }
}

@Module({ imports: [TemplateAssetsModule], controllers: [BuilderController], providers: [BuilderService], exports: [BuilderService] })
export class BuilderModule {}
