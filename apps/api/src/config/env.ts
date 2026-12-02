import { z } from "zod";

const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_URL: z.url(),
  BETTER_AUTH_URL: z.url().optional(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),

  S3_ENDPOINT: optional,
  S3_REGION: z.string().default("auto"),
  S3_ACCESS_KEY_ID: optional,
  S3_SECRET_ACCESS_KEY: optional,
  S3_BUCKET_PRIVATE: z.string().default("pryntkit-private"),
  S3_BUCKET_PUBLIC: z.string().default("pryntkit-public"),
  S3_PUBLIC_BASE_URL: optional,
  S3_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  /** Development-only local storage directory (defaults to <repo>/.local/storage). */
  STORAGE_LOCAL_DIR: optional,

  PAYSTACK_SECRET_KEY: optional,
  PAYSTACK_PUBLIC_KEY: optional,
  PAYSTACK_BASE_URL: z.url().default("https://api.paystack.co"),
  /** Days of access granted per template purchase (business rule: 7). */
  TEMPLATE_ACCESS_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  /** Promotions never reduce a sale below this amount (KES cents). */
  MIN_CHARGE_CENTS: z.coerce.number().int().min(100).default(1000),

  SENTRY_DSN: optional,

  /** Encrypts integration secrets and signs poster download links. Falls back to BETTER_AUTH_SECRET. */
  INTEGRATION_SECRET: z.string().min(32).optional(),
  /** Development/tests only: lets verification and webhook URLs point at localhost. Refused in production. */
  INTEGRATION_ALLOW_PRIVATE_NETWORK: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /** AI writing assistant. Only "openrouter" is supported; anything else (or no key) switches it off. */
  AI_PROVIDER: z.string().trim().toLowerCase().default("openrouter"),
  AI_API_KEY: z.string().trim().optional().transform((v) => v || undefined),
  /** OpenRouter model id, e.g. a Gemini model. See https://openrouter.ai/models. */
  AI_MODEL: z.string().trim().min(1).default("google/gemini-2.5-flash"),
  /** OpenAI-compatible endpoint; OpenRouter by default. */
  AI_BASE_URL: z.url().default("https://openrouter.ai/api/v1"),
  /** AI suggestions per customer per 24 hours (staff get 10x). */
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(30),
  /** Webhook delivery and campaign sweeps inside the API process ("off" in tests, which drive them directly). */
  BACKGROUND_JOBS: z.enum(["on", "off"]).default("on"),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid API environment configuration:\n${issues}`);
  }
  if (parsed.data.NODE_ENV === "production" && parsed.data.INTEGRATION_ALLOW_PRIVATE_NETWORK) {
    throw new Error("Invalid API environment configuration:\n  - INTEGRATION_ALLOW_PRIVATE_NETWORK must be false in production");
  }
  return parsed.data;
}

export const ENV = Symbol("ENV");
