import "server-only";
import { createAuth } from "@pryntkit/auth";
import { getPrisma } from "@pryntkit/db";
import { nextCookies } from "better-auth/next-js";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** The Better Auth instance. Mounted at /api/auth/* and used by server components and actions. */
export const auth = createAuth({
  prisma: getPrisma(),
  baseURL: process.env.BETTER_AUTH_URL ?? required("APP_URL"),
  secret: required("BETTER_AUTH_SECRET"),
  plugins: [nextCookies()],
});
