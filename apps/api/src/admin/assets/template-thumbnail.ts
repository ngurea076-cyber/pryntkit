import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { PrismaClient } from "@pryntkit/db";
import type { Response } from "express";
import { memoryStorage } from "multer";
import sharp from "sharp";
import { AuditService } from "../../audit/audit.service.js";
import { CurrentUser, Public, RequirePermissions } from "../../auth/auth.decorators.js";
import type { AuthenticatedRequest, RequestUser } from "../../auth/auth.types.js";
import { PRISMA } from "../../prisma/prisma.service.js";
import { buildObjectKey, StorageService } from "../../storage/storage.service.js";
import { MAX_UPLOAD_BYTES, processImage } from "../../uploads/uploads.service.js";

export const THUMBNAIL_SIDE = 1200;

/** Public URL of a custom thumbnail. The file name changes with every upload, so it can be cached forever. */
export function thumbnailPath(templateId: string, key: string): string {
  return `/api/v1/template-thumbnails/${templateId}/${key.split("/").pop()}`;
}

/** Listing image: the uploaded 1:1 thumbnail when there is one, otherwise the rendered design preview. */
export function listingImage(row: { id: string; previewUrl: string; thumbnailKey: string | null }): string {
  return row.thumbnailKey ? thumbnailPath(row.id, row.thumbnailKey) : row.previewUrl;
}

@Injectable()
export class TemplateThumbnailService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /** Validates and re-encodes the image (via processImage), then centre-crops it to a 1:1 square. */
  async set(actorId: string, templateId: string, file: { buffer: Buffer } | undefined, req: AuthenticatedRequest) {
    if (!file?.buffer?.length) throw new BadRequestException("Choose an image to upload");
    const t = await this.prisma.template.findUnique({ where: { id: templateId }, select: { id: true, thumbnailKey: true } });
    if (!t) throw new NotFoundException("Template not found");
    const { data, info } = await processImage(file.buffer);
    if (Math.min(info.width, info.height) < 300) throw new BadRequestException("Use an image at least 300 × 300 pixels");
    const square = await sharp(data)
      .resize({ width: THUMBNAIL_SIDE, height: THUMBNAIL_SIDE, fit: "cover", position: "centre", withoutEnlargement: false })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
    const key = buildObjectKey("template-thumbnails", "jpg");
    await this.storage.putObject("private", key, square, "image/jpeg");
    await this.prisma.template.update({ where: { id: templateId }, data: { thumbnailKey: key } });
    if (t.thumbnailKey) await this.storage.deleteObject("private", t.thumbnailKey).catch(() => undefined);
    await this.audit.record({ actorId, action: "template.thumbnail.set", resourceType: "template", resourceId: templateId, request: req });
    return { thumbnailUrl: thumbnailPath(templateId, key), cropped: info.width !== info.height };
  }

  async clear(actorId: string, templateId: string, req: AuthenticatedRequest) {
    const t = await this.prisma.template.findUnique({ where: { id: templateId }, select: { thumbnailKey: true, previewUrl: true } });
    if (!t) throw new NotFoundException("Template not found");
    if (t.thumbnailKey) {
      await this.prisma.template.update({ where: { id: templateId }, data: { thumbnailKey: null } });
      await this.storage.deleteObject("private", t.thumbnailKey).catch(() => undefined);
      await this.audit.record({ actorId, action: "template.thumbnail.clear", resourceType: "template", resourceId: templateId, request: req });
    }
    return { thumbnailUrl: t.previewUrl };
  }

  async content(templateId: string, file: string) {
    const t = await this.prisma.template.findUnique({ where: { id: templateId }, select: { thumbnailKey: true } });
    // Only the current file is served; old URLs stop working once replaced.
    if (!t?.thumbnailKey || t.thumbnailKey.split("/").pop() !== file) throw new NotFoundException("Thumbnail not found");
    const obj = await this.storage.getObject("private", t.thumbnailKey);
    if (!obj) throw new NotFoundException("Thumbnail file missing");
    return obj;
  }
}

@Controller()
export class TemplateThumbnailController {
  constructor(private readonly thumbs: TemplateThumbnailService) {}

  @Post("admin/templates/:id/thumbnail")
  @RequirePermissions({ template: ["update"] })
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 } }))
  upload(@CurrentUser() u: RequestUser, @Param("id", new ParseUUIDPipe()) id: string, @UploadedFile() file: Express.Multer.File | undefined, @Req() req: AuthenticatedRequest) {
    return this.thumbs.set(u.id, id, file, req);
  }

  @Delete("admin/templates/:id/thumbnail")
  @RequirePermissions({ template: ["update"] })
  clear(@CurrentUser() u: RequestUser, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest) {
    return this.thumbs.clear(u.id, id, req);
  }

  /** Public: listing thumbnails are marketing images shown to every visitor. */
  @Public()
  @Get("template-thumbnails/:id/:file")
  async content(@Param("id", new ParseUUIDPipe()) id: string, @Param("file") file: string, @Res() res: Response) {
    const obj = await this.thumbs.content(id, file);
    res
      .status(200)
      .setHeader("Content-Type", obj.contentType)
      .setHeader("Content-Length", String(obj.body.length))
      .setHeader("Cache-Control", "public, max-age=31536000, immutable")
      .setHeader("X-Content-Type-Options", "nosniff")
      .setHeader("Content-Security-Policy", "default-src 'none'")
      .send(obj.body);
  }
}
