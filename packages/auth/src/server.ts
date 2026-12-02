import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin } from "better-auth/plugins";
import type { PrismaClient } from "@pryntkit/db";
import { deleteAccountEmail, passwordResetEmail, sendEmail, verificationEmail } from "@pryntkit/email";
import { ac, MIN_PASSWORD_LENGTH, roles } from "./permissions.js";

export interface CreateAuthOptions {
  prisma: PrismaClient;
  /** Public site URL where the Better Auth handler is mounted (Next.js). */
  baseURL: string;
  secret: string;
  /** Extra origins allowed to call auth endpoints (the site origin is always trusted). */
  trustedOrigins?: string[];
  /** Integration plugins appended last (e.g. `nextCookies()` in the Next.js app). */
  plugins?: BetterAuthPlugin[];
  /** Email delivery override (tests). Defaults to the shared Resend sender. */
  sendEmail?: typeof sendEmail;
  /**
   * Require a verified email before sign-in. Defaults to AUTH_REQUIRE_EMAIL_VERIFICATION
   * (anything but "false" means required). When off, sign-up signs the user in immediately
   * and no verification email is sent.
   */
  requireEmailVerification?: boolean;
}

/** Account types: "personal" designs and downloads; "creator" also runs event poster campaigns. */
export const ACCOUNT_TYPES = ["personal", "creator"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export const normalizeAccountType = (v: unknown): AccountType => (v === "creator" ? "creator" : "personal");

/** Google sign-in is offered when both credentials are configured. */
export function googleConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function emailVerificationRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.AUTH_REQUIRE_EMAIL_VERIFICATION !== "false";
}

export const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24; // refresh daily

export function createAuth(options: CreateAuthOptions) {
  const deliver = options.sendEmail ?? sendEmail;
  const isProduction = process.env.NODE_ENV === "production";
  const requireVerification = options.requireEmailVerification ?? emailVerificationRequired();

  // Better Auth recommends not awaiting delivery inside these callbacks so response timing
  // does not reveal whether an account exists. Failures are logged for monitoring.
  const dispatch = (to: string, email: { subject: string; html: string; text: string }, tag: string) => {
    void deliver({ to, ...email, tags: { category: tag } }).catch((error: unknown) => {
      console.error(`[auth] failed to send ${tag} email`, error);
    });
  };

  return betterAuth({
    appName: "PryntKit",
    baseURL: options.baseURL,
    secret: options.secret,
    trustedOrigins: [options.baseURL, ...(options.trustedOrigins ?? [])],
    database: prismaAdapter(options.prisma, { provider: "postgresql" }),

    advanced: {
      database: { generateId: "uuid" },
      useSecureCookies: isProduction,
      cookiePrefix: "pryntkit",
    },

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: requireVerification,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url }) => {
        dispatch(user.email, passwordResetEmail(user.name, url), "password_reset");
      },
    },

    socialProviders: googleConfigured()
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            // Always let people choose which Google account to use.
            prompt: "select_account",
          },
        }
      : {},

    emailVerification: {
      sendOnSignUp: requireVerification,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60,
      sendVerificationEmail: async ({ user, url }) => {
        dispatch(user.email, verificationEmail(user.name, url), "email_verification");
      },
    },

    user: {
      additionalFields: {
        phone: { type: "string", required: false, input: true },
        accountType: { type: "string", required: false, input: true, defaultValue: "personal" },
      },
      changeEmail: { enabled: false },
      deleteUser: {
        enabled: true,
        sendDeleteAccountVerification: async ({ user, url }) => {
          dispatch(user.email, deleteAccountEmail(user.name, url), "account_deletion");
        },
        beforeDelete: async (user) => {
          await options.prisma.auditLog.create({
            data: { actorId: null, action: "user.delete", resourceType: "user", resourceId: user.id },
          });
        },
      },
    },

    // Only "personal" or "creator" is ever stored, whatever a client sends.
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: { ...user, accountType: normalizeAccountType((user as { accountType?: unknown }).accountType) } }) },
        update: {
          before: async (user) =>
            "accountType" in user ? { data: { ...user, accountType: normalizeAccountType((user as { accountType?: unknown }).accountType) } } : { data: user },
        },
      },
    },

    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
      // Cookie cache is disabled so that revoked sessions stop working immediately in both Next.js and NestJS.
      cookieCache: { enabled: false },
    },

    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/request-password-reset": { window: 300, max: 3 },
        "/send-verification-email": { window: 300, max: 3 },
        "/delete-user": { window: 300, max: 3 },
      },
    },

    plugins: [
      admin({
        ac,
        roles,
        defaultRole: "customer",
        adminRoles: ["super_admin"],
      }),
      ...(options.plugins ?? []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
export type SessionUser = AuthSession["user"];
