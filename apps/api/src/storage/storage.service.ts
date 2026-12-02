import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Global, Inject, Injectable, Module, ServiceUnavailableException } from "@nestjs/common";
import { ENV, type Env } from "../config/env.js";

export type BucketKind = "private" | "public";

const MAX_SIGNED_URL_SECONDS = 60 * 60;

/** Object keys are generated server-side only; client-supplied names are never used as paths. */
export function buildObjectKey(prefix: string, extension: string): string {
  const safePrefix = prefix.replace(/[^a-z0-9/_-]/gi, "").replace(/^\/+|\/+$/g, "");
  const safeExt = extension.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 10);
  const day = new Date().toISOString().slice(0, 10);
  return `${safePrefix}/${day}/${randomUUID()}${safeExt ? `.${safeExt}` : ""}`;
}

/** Finds the monorepo root (the directory containing pnpm-workspace.yaml). */
function repoRoot(start = process.cwd()): string {
  let dir = start;
  while (!existsSync(path.join(dir, "pnpm-workspace.yaml"))) {
    const parent = path.dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
  return dir;
}

/**
 * Development fallback when no S3/R2 credentials are configured: objects are stored under
 * .local/storage (gitignored) and only served through authenticated API routes.
 * Never enabled when NODE_ENV=production.
 */
export class LocalDiskStore {
  constructor(private readonly root: string) {}

  private file(bucket: string, key: string): string {
    const resolved = path.resolve(this.root, bucket, key);
    if (!resolved.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Invalid storage key");
    return resolved;
  }

  async put(bucket: string, key: string, body: Uint8Array, contentType: string): Promise<void> {
    const file = this.file(bucket, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
    await writeFile(file + ".meta.json", JSON.stringify({ contentType }));
  }

  async get(bucket: string, key: string): Promise<{ body: Buffer; contentType: string } | null> {
    const file = this.file(bucket, key);
    try {
      const [body, meta] = await Promise.all([readFile(file), readFile(file + ".meta.json", "utf8")]);
      return { body, contentType: (JSON.parse(meta) as { contentType: string }).contentType };
    } catch (e) {
      if ((e as { code?: string }).code === "ENOENT") return null;
      throw e;
    }
  }

  async head(bucket: string, key: string): Promise<{ size: number } | null> {
    try {
      return { size: (await stat(this.file(bucket, key))).size };
    } catch {
      return null;
    }
  }

  async delete(bucket: string, key: string): Promise<void> {
    const file = this.file(bucket, key);
    await rm(file, { force: true });
    await rm(file + ".meta.json", { force: true });
  }
}

/**
 * Cloudflare R2 / S3-compatible storage (local disk in development when no credentials are set).
 * Customer files, exports and production artwork live in the private bucket and are only reachable
 * through authenticated routes or short-lived signed URLs.
 */
@Injectable()
export class StorageService {
  private readonly client: S3Client | null;
  private readonly local: LocalDiskStore | null;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.client =
      env.S3_ENDPOINT && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? new S3Client({
            region: env.S3_REGION,
            endpoint: env.S3_ENDPOINT,
            forcePathStyle: env.S3_FORCE_PATH_STYLE,
            credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
          })
        : null;
    this.local =
      !this.client && env.NODE_ENV !== "production"
        ? new LocalDiskStore(env.STORAGE_LOCAL_DIR ?? path.join(repoRoot(), ".local", "storage"))
        : null;
  }

  get configured(): boolean {
    return this.client !== null || this.local !== null;
  }

  get driver(): "s3" | "local" | null {
    return this.client ? "s3" : this.local ? "local" : null;
  }

  private requireClient(): S3Client {
    if (!this.client) throw new ServiceUnavailableException("Object storage is not configured");
    return this.client;
  }

  bucket(kind: BucketKind): string {
    return kind === "private" ? this.env.S3_BUCKET_PRIVATE : this.env.S3_BUCKET_PUBLIC;
  }

  async putObject(kind: BucketKind, key: string, body: Uint8Array | Buffer, contentType: string): Promise<void> {
    if (this.local) return this.local.put(this.bucket(kind), key, body, contentType);
    await this.requireClient().send(
      new PutObjectCommand({ Bucket: this.bucket(kind), Key: key, Body: body, ContentType: contentType }),
    );
  }

  /** Reads a whole object (e.g. uploads embedded into exports). */
  async getObject(kind: BucketKind, key: string): Promise<{ body: Buffer; contentType: string } | null> {
    if (this.local) return this.local.get(this.bucket(kind), key);
    try {
      const res = await this.requireClient().send(new GetObjectCommand({ Bucket: this.bucket(kind), Key: key }));
      const bytes = await res.Body?.transformToByteArray();
      return bytes ? { body: Buffer.from(bytes), contentType: res.ContentType ?? "application/octet-stream" } : null;
    } catch (error) {
      if ((error as { name?: string }).name === "NoSuchKey") return null;
      throw error;
    }
  }

  async headObject(kind: BucketKind, key: string): Promise<{ size: number; contentType?: string } | null> {
    if (this.local) return this.local.head(this.bucket(kind), key);
    try {
      const res = await this.requireClient().send(new HeadObjectCommand({ Bucket: this.bucket(kind), Key: key }));
      return { size: res.ContentLength ?? 0, contentType: res.ContentType };
    } catch (error) {
      if ((error as { name?: string }).name === "NotFound") return null;
      throw error;
    }
  }

  async deleteObject(kind: BucketKind, key: string): Promise<void> {
    if (this.local) return this.local.delete(this.bucket(kind), key);
    await this.requireClient().send(new DeleteObjectCommand({ Bucket: this.bucket(kind), Key: key }));
  }

  /** Presigned PUT for direct browser uploads (S3/R2 only). Content type and length are bound into the signature. */
  async createUploadUrl(
    kind: BucketKind,
    key: string,
    contentType: string,
    contentLength: number,
    expiresInSeconds = 300,
  ): Promise<string> {
    return getSignedUrl(
      this.requireClient(),
      new PutObjectCommand({
        Bucket: this.bucket(kind),
        Key: key,
        ContentType: contentType,
        ContentLength: contentLength,
      }),
      { expiresIn: Math.min(expiresInSeconds, MAX_SIGNED_URL_SECONDS) },
    );
  }

  /** Short-lived signed download URL (S3/R2 only). Callers must perform entitlement/ownership checks first. */
  async createDownloadUrl(key: string, downloadFileName?: string, expiresInSeconds = 300): Promise<string> {
    const disposition = downloadFileName
      ? `attachment; filename="${downloadFileName.replace(/[^\w.\- ]/g, "_")}"`
      : undefined;
    return getSignedUrl(
      this.requireClient(),
      new GetObjectCommand({ Bucket: this.bucket("private"), Key: key, ResponseContentDisposition: disposition }),
      { expiresIn: Math.min(expiresInSeconds, MAX_SIGNED_URL_SECONDS) },
    );
  }

  publicUrl(key: string): string {
    if (!this.env.S3_PUBLIC_BASE_URL) throw new ServiceUnavailableException("S3_PUBLIC_BASE_URL is not configured");
    return `${this.env.S3_PUBLIC_BASE_URL.replace(/\/$/, "")}/${key}`;
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
