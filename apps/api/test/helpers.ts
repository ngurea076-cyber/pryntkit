import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PrismaClient } from "@pryntkit/db";
import type { Env } from "../src/config/env.js";
import { DesignsService } from "../src/designs/designs.service.js";
import { EntitlementsService } from "../src/payments/entitlements.service.js";
import { StorageService } from "../src/storage/storage.service.js";
import { UploadsService } from "../src/uploads/uploads.service.js";
import { TemplateAssetsService } from "../src/admin/assets/template-assets.controller.js";
import { TemplateSharesService } from "../src/sharing/template-shares.service.js";
import { AuditService } from "../src/audit/audit.service.js";

/** Local-disk storage in a throwaway temp directory. */
export function testStorage(): StorageService {
  const dir = mkdtempSync(path.join(tmpdir(), "pryntkit-storage-"));
  return new StorageService({
    NODE_ENV: "test",
    STORAGE_LOCAL_DIR: dir,
    S3_BUCKET_PRIVATE: "private",
    S3_BUCKET_PUBLIC: "public",
  } as Env);
}

export function testServices(prisma: PrismaClient) {
  const entitlements = new EntitlementsService(prisma);
  const storage = testStorage();
  const uploads = new UploadsService(prisma, storage);
  const assets = new TemplateAssetsService(prisma, storage, new AuditService(prisma));
  const shares = new TemplateSharesService(prisma, { APP_URL: "http://localhost:3000" } as Env, entitlements, assets);
  const designs = new DesignsService(prisma, entitlements, uploads, assets, shares);
  return { entitlements, uploads, assets, designs, storage, shares };
}
