import path from "node:path";
import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

loadEnv({ path: path.join(import.meta.dirname, ".env"), quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // DATABASE_URL is required for migrate/studio; `prisma generate` works without it (CI builds).
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
