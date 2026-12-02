import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  applyFields,
  defaultValues,
  designDocument,
  type DesignDocument,
  type FieldValues,
  parseImageValue,
  QR_CONTENT_TYPES,
  referencedUploads,
  type TemplateField,
  templateFields,
  validateQrContent,
  validateValues,
} from "@pryntkit/design-schema";
import type { PrismaClient } from "@pryntkit/db";
import { exportJpg, exportPdf, exportPng } from "@pryntkit/exporter";
import { renderSvg, textWarnings } from "@pryntkit/renderer";
import { z } from "zod";
import { publishedOrPrivate } from "../catalog/catalog.service.js";
import { TemplateSharesService } from "../sharing/template-shares.service.js";
import { EntitlementsService } from "../payments/entitlements.service.js";
import { UploadsService } from "../uploads/uploads.service.js";
import { TemplateAssetsService } from "../admin/assets/template-assets.controller.js";
import { PRISMA } from "../prisma/prisma.service.js";

export const MAX_DESIGNS_PER_USER = 500;
export const REVISION_HISTORY_LIMIT = 50;

export const createDesignBody = z.object({
  templateId: z.uuid(),
  /** Edits made before signing in (guest editor). Invalid or outdated entries fall back to the defaults. */
  values: z.record(z.string(), z.unknown()).optional(),
  title: z.string().trim().min(1).max(80).optional(),
});
export const updateDesignBody = z.object({
  /** The revision this edit is based on (optimistic concurrency). */
  revision: z.number().int().min(1),
  values: z.record(z.string(), z.unknown()).optional(),
  title: z.string().trim().min(1).max(80).optional(),
});
export const listDesignsQuery = z.object({
  /** Folder id, or "none" for designs not in a folder. */
  folder: z.union([z.uuid(), z.literal("none")]).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(["updated", "created", "title"]).default("updated"),
});
export const restoreBody =z.object({ revision: z.number().int().min(1), fromRevision: z.number().int().min(1) });
export const qrValidateBody = z.object({ field: z.string().max(41), content: z.string().max(2000) });
export const EXPORT_FORMATS = ["pdf", "png", "jpg", "svg"] as const;
export const exportQuery = z.object({
  format: z.enum(EXPORT_FORMATS).default("pdf"),
  bleed: z.enum(["0", "1"]).default("0"),
  /** PDF only: trim marks outside the bleed. */
  cropMarks: z.enum(["0", "1"]).default("0"),
  /** PNG/JPG for print designs. */
  dpi: z.coerce.number().int().min(72).max(600).default(300),
  page: z.coerce.number().int().min(1).max(64).default(1),
});

/** Bounded concurrency for CPU-heavy exports within one API process. */
class Semaphore {
  private active = 0;
  private readonly queue: (() => void)[] = [];
  constructor(private readonly max: number) {}
  async run<T>(fn: () => Promise<T> | T): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}
const exportSlots = new Semaphore(2);

/** Simple per-user sliding window so one account can't monopolise rendering. */
const EXPORT_LIMIT = { max: 30, windowMs: 60_000 };
const exportHits = new Map<string, number[]>();
function allowExport(userId: string): boolean {
  const now = Date.now();
  const hits = (exportHits.get(userId) ?? []).filter((t) => now - t < EXPORT_LIMIT.windowMs);
  if (hits.length >= EXPORT_LIMIT.max) {
    exportHits.set(userId, hits);
    return false;
  }
  hits.push(now);
  exportHits.set(userId, hits);
  return true;
}

type Access = { canEdit: boolean; canDownload: boolean; reason: string | null; expiresAt: Date | null };

const designInclude = {
  template: { select: { id: true, slug: true, title: true, access: true, isPrivate: true, sizeLabel: true, previewUrl: true, status: true } },
  templateVersion: { select: { id: true, version: true, document: true, fields: true } },
} as const;

@Injectable()
export class DesignsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly entitlements: EntitlementsService,
    private readonly uploads: UploadsService,
    private readonly assets: TemplateAssetsService,
    private readonly shares: TemplateSharesService,
  ) {}

  /**
   * Server-side entitlement check. Free templates: always. Premium: an active, payment-verified
   * entitlement is required; after expiry designs stay viewable but editing and downloads lock.
   */
  private async access(userId: string, template: { id: string; access: "FREE" | "PREMIUM"; isPrivate?: boolean }): Promise<Access> {
    // Private templates: an active "use" invitation is required on top of the normal pricing rules.
    if (template.isPrivate && !(await this.shares.activeShare(userId, template.id, "USE"))) {
      return { canEdit: false, canDownload: false, reason: "SHARE_ENDED", expiresAt: null };
    }
    if (template.access === "FREE") return { canEdit: true, canDownload: true, reason: null, expiresAt: null };
    const a = await this.entitlements.access(userId, template.id);
    return a.active
      ? { canEdit: true, canDownload: true, reason: null, expiresAt: a.expiresAt }
      : { canEdit: false, canDownload: false, reason: a.expiresAt ? "ACCESS_EXPIRED" : "PURCHASE_REQUIRED", expiresAt: a.expiresAt };
  }

  private parseVersion(version: { document: unknown; fields: unknown }) {
    return { document: designDocument.parse(version.document), fields: templateFields.parse(version.fields) };
  }

  private async owned(userId: string, id: string) {
    const design = await this.prisma.design.findFirst({ where: { id, userId }, include: designInclude });
    // Same response for "doesn't exist" and "belongs to someone else".
    if (!design) throw new NotFoundException("Design not found");
    return design;
  }

  async create(userId: string, templateId: string, draft: { values?: Record<string, unknown>; title?: string } = {}) {
    const template = await this.prisma.template.findFirst({
      where: { ...publishedOrPrivate, id: templateId },
      select: { id: true, title: true, access: true, isPrivate: true, currentVersion: { select: { id: true, fields: true } } },
    });
    if (!template?.currentVersion) throw new NotFoundException("This template can't be customized yet");
    if (template.isPrivate && !(await this.shares.activeShare(userId, template.id, "USE"))) {
      throw new NotFoundException("This template can't be customized yet");
    }
    if (!(await this.access(userId, template)).canEdit) {
      throw new ForbiddenException({ message: "Purchase this template to customize it", code: "PURCHASE_REQUIRED" });
    }
    const count = await this.prisma.design.count({ where: { userId } });
    if (count >= MAX_DESIGNS_PER_USER) {
      throw new ConflictException(`You can keep up to ${MAX_DESIGNS_PER_USER} designs. Delete some to continue.`);
    }

    const fields = templateFields.parse(template.currentVersion.fields);
    const values = draft.values ? await this.draftValues(userId, fields, draft.values) : defaultValues(fields);
    const title = draft.title ?? template.title;
    const design = await this.prisma.$transaction(async (tx) => {
      const created = await tx.design.create({
        data: { userId, templateId: template.id, templateVersionId: template.currentVersion!.id, title, values },
        select: { id: true },
      });
      await tx.designRevision.create({ data: { designId: created.id, revision: 1, values } });
      return created;
    });
    return { id: design.id };
  }

  /**
   * Keeps every valid guest edit. Entries the template no longer accepts (it may have changed while
   * the guest was editing) are dropped individually, so signing in never discards the whole draft.
   */
  private async draftValues(userId: string, fields: TemplateField[], input: Record<string, unknown>): Promise<FieldValues> {
    const imageKeys = new Set(fields.filter((f) => f.type === "image").map((f) => f.key));
    let candidate = { ...input };
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = validateValues(fields, candidate);
      const bad = new Set(Object.keys(result.errors));
      if (bad.size === 0) {
        try {
          return await this.normalizeImages(userId, fields, result.values);
        } catch (e) {
          if (!(e instanceof UnprocessableEntityException)) throw e;
          // Images that aren't the user's own uploads: keep the text edits, reset the images.
          for (const k of imageKeys) bad.add(k);
        }
      }
      candidate = Object.fromEntries(Object.entries(candidate).filter(([k]) => !bad.has(k)));
    }
    return defaultValues(fields);
  }

  async list(userId: string, query: z.infer<typeof listDesignsQuery> = { sort: "updated" }) {
    const rows = await this.prisma.design.findMany({
      where: {
        userId,
        ...(query.folder === "none" ? { folderId: null } : query.folder ? { folderId: query.folder } : {}),
        ...(query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: "insensitive" as const } },
                { template: { title: { contains: query.q, mode: "insensitive" as const } } },
              ],
            }
          : {}),
      },
      orderBy:
        query.sort === "created" ? { createdAt: "desc" } : query.sort === "title" ? { title: "asc" } : { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        createdAt: true,
        folderId: true,
        values: true,
        template: { select: { slug: true, title: true, access: true, sizeLabel: true } },
        templateVersion: { select: { document: true, fields: true } },
      },
    });
    return {
      data: await Promise.all(
        rows.map(async (d) => {
          const { document, fields } = this.parseVersion(d.templateVersion);
          const values = d.values as FieldValues;
          // Thumbnails embed small versions of the customer's photos (an <img> can't load other URLs).
          const resolver = await this.imageResolver(userId, document, fields, values, "thumb");
          return {
            id: d.id,
            title: d.title,
            updatedAt: d.updatedAt,
            createdAt: d.createdAt,
            folderId: d.folderId,
            template: { ...d.template, access: d.template.access === "FREE" ? "free" : "premium" },
            // Thumbnail rendered from the customer's own values (same renderer as exports).
            previewSvg: renderSvg(applyFields(document, fields, values), { imageResolver: resolver }),
          };
        }),
      ),
    };
  }

  /** Maps "upload:<id>" to embedded data URIs for the user's own uploads (others are left unresolved). */
  private async imageResolver(userId: string, doc: DesignDocument, fields: TemplateField[], values: FieldValues, size: "full" | "thumb") {
    const assets = await this.assets.embedMap([doc], size);
    const owned = await this.uploads.ownedMany(userId, referencedUploads(fields, values));
    const uris = new Map<string, string>();
    for (const [id, u] of owned) {
      const uri = await this.uploads.dataUri(size === "thumb" ? u.thumbKey : u.key, u.mimeType);
      if (uri) uris.set(`upload:${id}`, uri);
    }
    return TemplateAssetsService.resolverWith(assets, (src) => uris.get(src) ?? (src.startsWith("upload:") ? null : src));
  }

  /**
   * Image values may only reference the user's own uploads; the photo's true proportions are
   * taken from the upload record (never from the client).
   */
  private async normalizeImages(userId: string, fields: TemplateField[], values: FieldValues): Promise<FieldValues> {
    const ids = referencedUploads(fields, values);
    if (ids.length === 0) return values;
    const owned = await this.uploads.ownedMany(userId, ids);
    const out = { ...values };
    const errors: Record<string, string> = {};
    for (const field of fields.filter((f) => f.type === "image")) {
      const img = parseImageValue(out[field.key] ?? "");
      if (!img) continue;
      const upload = owned.get(img.upload);
      if (!upload) {
        errors[field.key] = "Choose one of your own uploaded images";
        continue;
      }
      out[field.key] = JSON.stringify({ ...img, aspect: Math.round((upload.width / upload.height) * 10000) / 10000 });
    }
    if (Object.keys(errors).length) {
      throw new UnprocessableEntityException({ message: "Some fields need attention", fieldErrors: errors });
    }
    return out;
  }

  async get(userId: string, id: string) {
    const d = await this.owned(userId, id);
    const { document, fields } = this.parseVersion(d.templateVersion);
    return {
      id: d.id,
      title: d.title,
      revision: d.revision,
      values: d.values as FieldValues,
      updatedAt: d.updatedAt,
      template: {
        id: d.template.id,
        slug: d.template.slug,
        title: d.template.title,
        access: d.template.access === "FREE" ? "free" : "premium",
        sizeLabel: d.template.sizeLabel,
      },
      templateVersion: d.templateVersion.version,
      document,
      fields,
      access: await this.access(userId, d.template),
    };
  }

  async update(userId: string, id: string, input: z.infer<typeof updateDesignBody>) {
    const d = await this.owned(userId, id);
    if (!(await this.access(userId, d.template)).canEdit) {
      throw new ForbiddenException({ message: "Editing access has ended for this design", code: "ACCESS_EXPIRED" });
    }
    const { document, fields } = this.parseVersion(d.templateVersion);

    let values = d.values as FieldValues;
    if (input.values) {
      const result = validateValues(fields, input.values);
      if (Object.keys(result.errors).length) {
        throw new UnprocessableEntityException({ message: "Some fields need attention", fieldErrors: result.errors });
      }
      values = await this.normalizeImages(userId, fields, result.values);
    }

    const next = input.revision + 1;
    const saved = await this.prisma.$transaction(async (tx) => {
      // Atomic compare-and-set on the revision number.
      const { count } = await tx.design.updateMany({
        where: { id, userId, revision: input.revision },
        data: { values, revision: next, ...(input.title ? { title: input.title } : {}) },
      });
      if (count === 0) {
        const current = await tx.design.findUnique({ where: { id }, select: { revision: true } });
        throw new ConflictException({
          message: "This design was changed in another window. Reload to get the latest version.",
          code: "REVISION_CONFLICT",
          currentRevision: current?.revision ?? null,
        });
      }
      await tx.designRevision.create({ data: { designId: id, revision: next, values } });
      const stale = await tx.designRevision.findMany({
        where: { designId: id },
        orderBy: { revision: "desc" },
        skip: REVISION_HISTORY_LIMIT,
        select: { id: true },
      });
      if (stale.length) await tx.designRevision.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
      return tx.design.findUniqueOrThrow({ where: { id }, select: { revision: true, updatedAt: true, title: true } });
    });

    return { ...saved, warnings: textWarnings(applyFields(document, fields, values)) };
  }

  async revisions(userId: string, id: string) {
    await this.owned(userId, id);
    const rows = await this.prisma.designRevision.findMany({
      where: { designId: id },
      orderBy: { revision: "desc" },
      select: { revision: true, createdAt: true },
    });
    return { data: rows };
  }

  async restore(userId: string, id: string, input: z.infer<typeof restoreBody>) {
    await this.owned(userId, id);
    const old = await this.prisma.designRevision.findUnique({
      where: { designId_revision: { designId: id, revision: input.fromRevision } },
      select: { values: true },
    });
    if (!old) throw new NotFoundException("Revision not found");
    return this.update(userId, id, { revision: input.revision, values: old.values as Record<string, unknown> });
  }

  async duplicate(userId: string, id: string) {
    const d = await this.owned(userId, id);
    if (!(await this.access(userId, d.template)).canEdit) {
      throw new ForbiddenException({ message: "Editing access has ended for this design", code: "ACCESS_EXPIRED" });
    }
    const count = await this.prisma.design.count({ where: { userId } });
    if (count >= MAX_DESIGNS_PER_USER) throw new ConflictException(`You can keep up to ${MAX_DESIGNS_PER_USER} designs.`);
    const copy = await this.prisma.$transaction(async (tx) => {
      const created = await tx.design.create({
        data: {
          userId,
          templateId: d.templateId,
          templateVersionId: d.templateVersionId,
          title: `${d.title} (copy)`.slice(0, 80),
          values: d.values as object,
        },
        select: { id: true },
      });
      await tx.designRevision.create({ data: { designId: created.id, revision: 1, values: d.values as object } });
      return created;
    });
    return { id: copy.id };
  }

  async remove(userId: string, id: string) {
    await this.owned(userId, id);
    await this.prisma.design.delete({ where: { id } });
    return { deleted: true };
  }

  async export(userId: string, id: string, query: z.infer<typeof exportQuery>) {
    const d = await this.owned(userId, id);
    if (!(await this.access(userId, d.template)).canDownload) {
      throw new ForbiddenException({ message: "Download access has ended for this design", code: "ACCESS_EXPIRED" });
    }
    const { document, fields } = this.parseVersion(d.templateVersion);
    const values = d.values as FieldValues;
    // Stored values are re-validated before producing a file.
    const { errors } = validateValues(fields, values);
    if (Object.keys(errors).length) {
      throw new UnprocessableEntityException({ message: "Fix the highlighted fields before downloading", fieldErrors: errors });
    }
    const page = query.page - 1;
    if (page >= document.pages.length) throw new NotFoundException("Page not found");
    const resolved = applyFields(document, fields, values);
    const bleed = query.bleed === "1" && resolved.physical.unit === "mm";
    const base = d.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "design";
    const multi = resolved.pages.length > 1 ? `-p${query.page}` : "";
    const suffix = query.cropMarks === "1" ? "-print-marks" : bleed ? "-print-bleed" : "";

    // Photos are embedded into every export so files are self-contained.
    const imageResolver = await this.imageResolver(userId, resolved, fields, values, "full");

    if (query.format === "svg") {
      const svg = renderSvg(resolved, { page, physicalSize: true, withBleed: bleed, imageResolver, hidePlaceholders: true });
      return { body: Buffer.from(svg, "utf8"), contentType: "image/svg+xml; charset=utf-8", filename: `${base}${multi}${suffix}.svg` };
    }
    if (query.format === "pdf" && resolved.physical.unit !== "mm") {
      throw new UnprocessableEntityException({ message: "PDF is for print designs. Download PNG or JPG for social media designs." });
    }
    if (!allowExport(userId)) {
      throw new HttpException("You're downloading very quickly. Please wait a minute and try again.", HttpStatus.TOO_MANY_REQUESTS);
    }

    return exportSlots.run(async () => {
      if (query.format === "pdf") {
        const pdf = await exportPdf(resolved, { bleed, cropMarks: query.cropMarks === "1", title: d.title, imageResolver });
        // A PDF contains every page.
        return { body: pdf, contentType: "application/pdf", filename: `${base}${suffix}.pdf` };
      }
      const opts = { page, dpi: query.dpi, scale: 1, bleed, imageResolver };
      const raster = query.format === "png" ? exportPng(resolved, opts) : exportJpg(resolved, opts);
      return {
        body: raster.data,
        contentType: query.format === "png" ? "image/png" : "image/jpeg",
        filename: `${base}${multi}${suffix}.${query.format}`,
      };
    });
  }

  async validateQr(userId: string, id: string, input: z.infer<typeof qrValidateBody>) {
    const d = await this.owned(userId, id);
    const { fields } = this.parseVersion(d.templateVersion);
    const field = fields.find((f) => f.key === input.field && f.type === "qr");
    if (!field) throw new NotFoundException("QR field not found");
    return validateQrContent(input.content, field.qrTypes ?? QR_CONTENT_TYPES);
  }
}
