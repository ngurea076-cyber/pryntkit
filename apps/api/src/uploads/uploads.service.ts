import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from "@nestjs/common";
import type { PrismaClient } from "@pryntkit/db";
import sharp, { type Metadata } from "sharp";
import { PRISMA } from "../prisma/prisma.service.js";
import { buildObjectKey, StorageService } from "../storage/storage.service.js";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOADS_PER_USER = 300;
export const MAX_STORAGE_BYTES_PER_USER = 500 * 1024 * 1024;
const MAX_SIDE = 4000;
const THUMB_SIDE = 480;
const ACCEPTED = new Set(["jpeg", "png", "webp"]);

/**
 * Decodes and re-encodes an image: rejects non-images, SVG and decompression bombs, applies EXIF
 * orientation, strips all metadata (including GPS), caps the size and creates a thumbnail.
 * Transparency is kept (PNG); everything else becomes JPEG.
 */
export async function processImage(buffer: Buffer) {
  let meta: Metadata;
  try {
    meta = await sharp(buffer, { limitInputPixels: 50_000_000 }).metadata();
  } catch {
    throw new BadRequestException("That file isn't a supported image. Use JPG, PNG or WebP.");
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) {
    throw new BadRequestException("Use a JPG, PNG or WebP image.");
  }
  const base = sharp(buffer, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true });
  const keepAlpha = meta.hasAlpha === true;
  try {
    const { data, info } = await (keepAlpha ? base.png({ compressionLevel: 9 }) : base.jpeg({ quality: 90, mozjpeg: true })).toBuffer({
      resolveWithObject: true,
    });
    const thumb = await sharp(data)
      .resize({ width: THUMB_SIDE, height: THUMB_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .flatten({ background: "#ffffff" })
      .toBuffer();
    return { data, info, thumb, keepAlpha, mimeType: keepAlpha ? "image/png" : "image/jpeg" };
  } catch {
    // A valid header with damaged image data: a client error, not a server failure.
    throw new BadRequestException("That image file is damaged or incomplete. Try exporting it again.");
  }
}

export interface UploadInfo {
  id: string;
  width: number;
  height: number;
  mimeType: string;
  bytes: number;
}

/**
 * Customer image uploads. Every file is decoded and re-encoded by sharp: this rejects non-images
 * and decompression bombs, applies EXIF orientation, strips metadata (including GPS location),
 * and caps the resolution. Files are stored privately and only served to their owner.
 */
@Injectable()
export class UploadsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly storage: StorageService,
  ) {}

  async create(userId: string, file: { buffer: Buffer; size: number } | undefined): Promise<UploadInfo> {
    if (!file?.buffer?.length) throw new BadRequestException("Choose an image to upload");
    if (file.size > MAX_UPLOAD_BYTES) throw new PayloadTooLargeException("Images must be 10 MB or smaller");

    const usage = await this.prisma.upload.aggregate({ where: { userId }, _count: true, _sum: { bytes: true } });
    if (usage._count >= MAX_UPLOADS_PER_USER || (usage._sum.bytes ?? 0) + file.size > MAX_STORAGE_BYTES_PER_USER) {
      throw new ForbiddenException("Upload limit reached. Delete some photos to upload more.");
    }

    const { data, info, thumb, mimeType, keepAlpha } = await processImage(file.buffer);
    const key = buildObjectKey(`uploads/${userId}`, keepAlpha ? "png" : "jpg");
    const thumbKey = buildObjectKey(`uploads/${userId}/thumbs`, "jpg");
    await this.storage.putObject("private", key, data, mimeType);
    await this.storage.putObject("private", thumbKey, thumb, "image/jpeg");

    return this.prisma.upload.create({
      data: { userId, key, thumbKey, mimeType, width: info.width, height: info.height, bytes: data.length },
      select: { id: true, width: true, height: true, mimeType: true, bytes: true },
    });
  }

  async list(userId: string) {
    const rows = await this.prisma.upload.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, width: true, height: true, mimeType: true, bytes: true, createdAt: true },
    });
    return { data: rows };
  }

  async content(userId: string, id: string, size: "full" | "thumb") {
    const upload = await this.prisma.upload.findFirst({ where: { id, userId } });
    if (!upload) throw new NotFoundException("Image not found");
    const obj = await this.storage.getObject("private", size === "thumb" ? upload.thumbKey : upload.key);
    if (!obj) throw new NotFoundException("Image file missing");
    return obj;
  }

  async remove(userId: string, id: string) {
    const upload = await this.prisma.upload.findFirst({ where: { id, userId } });
    if (!upload) throw new NotFoundException("Image not found");
    await this.prisma.upload.delete({ where: { id } });
    await Promise.allSettled([this.storage.deleteObject("private", upload.key), this.storage.deleteObject("private", upload.thumbKey)]);
    return { deleted: true };
  }

  /** Ownership + metadata for uploads referenced by a design (all must belong to the user). */
  async ownedMany(userId: string, ids: string[]) {
    if (ids.length === 0) return new Map<string, { width: number; height: number; key: string; thumbKey: string; mimeType: string }>();
    const rows = await this.prisma.upload.findMany({
      where: { userId, id: { in: [...new Set(ids)] } },
      select: { id: true, width: true, height: true, key: true, thumbKey: true, mimeType: true },
    });
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** Data URI for embedding an upload into an export or thumbnail. */
  async dataUri(key: string, fallbackType = "image/jpeg"): Promise<string | null> {
    const obj = await this.storage.getObject("private", key);
    return obj ? `data:${obj.contentType || fallbackType};base64,${obj.body.toString("base64")}` : null;
  }
}
