import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

export * from "./generated/prisma/client.js";

export function createPrismaClient(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const globalForPrisma = globalThis as unknown as { __pryntkitPrisma?: PrismaClient };

/** Process-wide singleton (survives Next.js dev hot reloads). */
export function getPrisma(): PrismaClient {
  globalForPrisma.__pryntkitPrisma ??= createPrismaClient();
  return globalForPrisma.__pryntkitPrisma;
}
