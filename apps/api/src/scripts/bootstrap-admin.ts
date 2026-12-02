/**
 * One-time Super Admin provisioning.
 *
 *   BOOTSTRAP_ADMIN_EMAIL=you@example.com BOOTSTRAP_ADMIN_NAME="Your Name" pnpm admin:bootstrap
 *
 * - Refuses to run when any Super Admin already exists (further admins are assigned in the dashboard).
 * - Existing account with that email: promoted to super_admin.
 * - Otherwise: account created with an unguessable random password that is never displayed, the
 *   email is marked verified, and a password-reset link is sent so the owner sets their own password.
 */
import { randomBytes } from "node:crypto";
import { createAuth, serializeRoles } from "@pryntkit/auth";
import { createPrismaClient } from "@pryntkit/db";
import { z } from "zod";

const input = z
  .object({
    BOOTSTRAP_ADMIN_EMAIL: z.email("BOOTSTRAP_ADMIN_EMAIL must be a valid email"),
    BOOTSTRAP_ADMIN_NAME: z.string().trim().min(1, "BOOTSTRAP_ADMIN_NAME is required"),
    APP_URL: z.url(),
    BETTER_AUTH_URL: z.url().optional(),
    BETTER_AUTH_SECRET: z.string().min(32),
    DATABASE_URL: z.string().min(1),
  })
  .parse(process.env);

const prisma = createPrismaClient(input.DATABASE_URL);
const auth = createAuth({
  prisma,
  baseURL: input.BETTER_AUTH_URL ?? input.APP_URL,
  secret: input.BETTER_AUTH_SECRET,
});

async function main(): Promise<void> {
  const email = input.BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  const existingSuperAdmin = await prisma.user.findFirst({
    where: { role: { contains: "super_admin" } },
    select: { email: true },
  });
  if (existingSuperAdmin) {
    throw new Error("A Super Admin already exists. Assign additional admins from the admin dashboard.");
  }

  let user = await prisma.user.findUnique({ where: { email } });
  let created = false;

  if (!user) {
    await auth.api.signUpEmail({
      body: { email, name: input.BOOTSTRAP_ADMIN_NAME, password: randomBytes(48).toString("base64url") },
    });
    user = await prisma.user.findUniqueOrThrow({ where: { email } });
    created = true;
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { role: serializeRoles(["super_admin"]), emailVerified: true },
    }),
    prisma.auditLog.create({
      data: {
        actorId: null,
        action: "admin.bootstrap",
        resourceType: "user",
        resourceId: user.id,
        metadata: { email, createdAccount: created },
      },
    }),
  ]);

  if (created) {
    await auth.api.requestPasswordReset({ body: { email, redirectTo: `${input.APP_URL}/reset-password` } });
    console.info(`Super Admin account created for ${email}. A password-setup link has been emailed.`);
  } else {
    console.info(`Existing account ${email} promoted to Super Admin.`);
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    // Allow fire-and-forget email delivery to complete before disconnecting.
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await prisma.$disconnect();
  });
