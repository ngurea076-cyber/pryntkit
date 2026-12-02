import {
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { DesignDocument } from "@pryntkit/design-schema";
import type { PrismaClient } from "@pryntkit/db";
import type { Response } from "express";
import { memoryStorage } from "multer";
import { AuditService } from "../../audit/audit.service.js";
import { CurrentUser, Public, RequirePermissions } from "../../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../../auth/auth.types.js";
import { PRISMA } from "../../prisma/prisma.service.js";
import { buildObjectKey, StorageService } from "../../storage/storage.service.js";
import { MAX_UPLOAD_BYTES, processImage } from "../../uploads/uploads.service.js";
import { TemplateThumbnailController, TemplateThumbnailService } from "./template-thumbnail.js";

/** How template documents reference an asset (a same-origin path, so the design schema accepts it). */
export const ASSET_PATH = /^\/api\/v1\/template-assets\/([0-9a-f-]{36})(?:\/content)?$/;
export const assetPath = (id: string) => `/api/v1/template-assets/${id}/content`;

/** Asset ids used by a document's image elements. */
export function referencedAssets(doc: DesignDocument): string[] {
  const ids = new Set<string>();
  for (const page of doc.pages) {
    for (const el of page.elements) {
      if (el.type !== "image") continue;
      const m = ASSET_PATH.exec(el.src);
      if (m) ids.add(m[1]!);
    }
  }
  return [...ids];
}

@Injectable()
export class TemplateAssetsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /** `owner`: null = the staff library; a user id = that organizer's own library. */
  async create(actorId: string, file: { buffer: Buffer; size: number; originalname?: string } | undefined, req: AuthenticatedRequest, owner: string | null = null) {
    if (owner && (await this.prisma.templateAsset.count({ where: { ownerId: owner } })) >= 200) {
      throw new ConflictException("You can keep up to 200 images. Delete some to upload more.");
    }
    if (!file?.buffer?.length) throw new BadRequestException("Choose an image to upload");
    const { data, info, thumb, mimeType, keepAlpha } = await processImage(file.buffer);
    const key = buildObjectKey("template-assets", keepAlpha ? "png" : "jpg");
    const thumbKey = buildObjectKey("template-assets/thumbs", "jpg");
    await this.storage.putObject("private", key, data, mimeType);
    await this.storage.putObject("private", thumbKey, thumb, "image/jpeg");
    // Display name only (never used as a path).
    const name = (file.originalname ?? "image").replace(/\.[^.]+$/, "").replace(/[^\w\- ]+/g, " ").trim().slice(0, 80) || "image";
    const asset = await this.prisma.templateAsset.create({
      data: { name, key, thumbKey, mimeType, width: info.width, height: info.height, bytes: data.length, uploadedById: actorId, ownerId: owner },
      select: { id: true, name: true, width: true, height: true, mimeType: true, bytes: true, createdAt: true },
    });
    await this.audit.record({ actorId, action: "template_asset.upload", resourceType: "template_asset", resourceId: asset.id, metadata: { name }, request: req });
    return { ...asset, url: assetPath(asset.id) };
  }

  async list(owner: string | null = null) {
    const rows = await this.prisma.templateAsset.findMany({
      where: { ownerId: owner },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, name: true, width: true, height: true, mimeType: true, bytes: true, createdAt: true },
    });
    return { data: rows.map((r) => ({ ...r, url: assetPath(r.id) })) };
  }

  async content(id: string, size: "full" | "thumb") {
    const asset = await this.prisma.templateAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException("Image not found");
    const obj = await this.storage.getObject("private", size === "thumb" ? asset.thumbKey : asset.key);
    if (!obj) throw new NotFoundException("Image file missing");
    return obj;
  }

  /** Deleting is blocked while any template version or draft still uses the image. */
  async remove(actorId: string, id: string, req: AuthenticatedRequest, owner: string | null = null) {
    const asset = await this.prisma.templateAsset.findFirst({ where: { id, ownerId: owner } });
    if (!asset) throw new NotFoundException("Image not found");
    const needle = `%${id}%`;
    const [row] = await this.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT (SELECT COUNT(*) FROM "template_versions" WHERE "document"::text LIKE ${needle})
           + (SELECT COUNT(*) FROM "templates" WHERE "draftDocument"::text LIKE ${needle}) AS n`;
    if (Number(row?.n ?? 0) > 0) throw new ConflictException("This image is used by a template and can't be deleted");
    await this.prisma.templateAsset.delete({ where: { id } });
    await Promise.allSettled([this.storage.deleteObject("private", asset.key), this.storage.deleteObject("private", asset.thumbKey)]);
    await this.audit.record({ actorId, action: "template_asset.delete", resourceType: "template_asset", resourceId: id, request: req });
    return { deleted: true };
  }

  /**
   * Embeds template images as data URIs (exports, thumbnails and preview images must be
   * self-contained: an SVG shown via <img> or rasterised server-side can't load other URLs).
   */
  async embedMap(docs: DesignDocument[], size: "full" | "thumb" = "full"): Promise<Map<string, string>> {
    const ids = [...new Set(docs.flatMap(referencedAssets))];
    const map = new Map<string, string>();
    if (ids.length === 0) return map;
    const assets = await this.prisma.templateAsset.findMany({ where: { id: { in: ids } } });
    for (const a of assets) {
      const obj = await this.storage.getObject("private", size === "thumb" ? a.thumbKey : a.key);
      if (obj) map.set(a.id, `data:${obj.contentType};base64,${obj.body.toString("base64")}`);
    }
    return map;
  }

  /** Wraps an image resolver so template-asset paths become embedded data URIs. */
  static resolverWith(map: Map<string, string>, fallback: (src: string) => string | null = (s) => (s.startsWith("upload:") ? null : s)) {
    return (src: string) => {
      const m = ASSET_PATH.exec(src);
      if (m) return map.get(m[1]!) ?? null;
      return fallback(src);
    };
  }
}

@Controller()
export class TemplateAssetsController {
  constructor(private readonly assets: TemplateAssetsService) {}

  @Get("admin/template-assets")
  @RequirePermissions({ template: ["read"] })
  list() {
    return this.assets.list();
  }

  @Post("admin/template-assets")
  @RequirePermissions({ template: ["update"] })
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 } }))
  upload(@CurrentUser() u: RequestUser, @UploadedFile() file: Express.Multer.File | undefined, @Req() req: AuthenticatedRequest) {
    return this.assets.create(u.id, file, req);
  }

  @Delete("admin/template-assets/:id")
  @RequirePermissions({ template: ["update"] })
  remove(@CurrentUser() u: RequestUser, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest) {
    return this.assets.remove(u.id, id, req);
  }

  /** Public: template artwork is visible to everyone who views a template. */
  @Public()
  @Get("template-assets/:id/content")
  async content(@Param("id", new ParseUUIDPipe()) id: string, @Query("size") size: string | undefined, @Res() res: Response) {
    const obj = await this.assets.content(id, size === "thumb" ? "thumb" : "full");
    res
      .status(200)
      .setHeader("Content-Type", obj.contentType)
      .setHeader("Content-Length", String(obj.body.length))
      // Asset files never change (a new upload gets a new id).
      .setHeader("Cache-Control", "public, max-age=31536000, immutable")
      .setHeader("X-Content-Type-Options", "nosniff")
      .setHeader("Content-Security-Policy", "default-src 'none'")
      .send(obj.body);
  }
}

@Module({
  controllers: [TemplateAssetsController, TemplateThumbnailController],
  providers: [TemplateAssetsService, TemplateThumbnailService],
  exports: [TemplateAssetsService],
})
export class TemplateAssetsModule {}
