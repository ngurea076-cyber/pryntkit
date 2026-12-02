import { createHash } from "node:crypto";
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import type { Request, Response } from "express";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { parseApiKey, safeEqualHex, sha256 } from "./crypto.js";
import { apiError, type IntegrationContext } from "./participation.service.js";

export const API_SCOPES = ["campaigns:read", "tickets:verify", "tickets:sync", "posters:generate", "posters:read", "webhooks:manage"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

const SCOPES_KEY = "pryntkit:apiScopes";
/** Scopes the API key must hold (all of them). */
export const RequireScopes = (...scopes: ApiScope[]) => SetMetadata(SCOPES_KEY, scopes);

export interface ApiKeyRequest extends Request {
  integration?: IntegrationContext;
}

export const CurrentIntegration = createParamDecorator((_: unknown, ctx: ExecutionContext): IntegrationContext => {
  const req = ctx.switchToHttp().getRequest<ApiKeyRequest>();
  if (!req.integration) throw apiError(401, "INVALID_API_KEY", "A valid API key is required");
  return req.integration;
});

/** Per-credential sliding window (per API process; put a shared limiter in front when scaling out). */
class SlidingWindow {
  private readonly hits = new Map<string, number[]>();
  allow(key: string, max: number, windowMs = 60_000, now = Date.now()): { ok: boolean; retryAfter: number } {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      this.hits.set(key, list);
      return { ok: false, retryAfter: Math.ceil((windowMs - (now - list[0]!)) / 1000) };
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10_000) this.hits.delete(this.hits.keys().next().value!);
    return { ok: true, retryAfter: 0 };
  }
}
export const keyLimiter = new SlidingWindow();
/** Failed key attempts per IP, so key guessing is slowed down. */
const badKeyLimiter = new SlidingWindow();

/**
 * Authenticates external applications by API key (never by cookies). Routes using it are marked
 * @Public() + @SkipOriginCheck() for the session guards and run this guard instead.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<ApiKeyRequest>();
    const res = context.switchToHttp().getResponse<Response>();
    const started = Date.now();
    const route = `${req.baseUrl ?? ""}${(req.route as { path?: string } | undefined)?.path ?? req.path}`;
    res.on("finish", () => {
      void this.prisma.apiRequestLog
        .create({
          data: {
            integrationId: req.integration?.id ?? null,
            credentialId: req.integration?.credentialId ?? null,
            method: req.method,
            route: route.slice(0, 200),
            statusCode: res.statusCode,
            durationMs: Date.now() - started,
            ipAddress: req.ip ?? null,
          },
        })
        .catch(() => undefined);
    });

    // Keys must never travel over plain HTTP (the proxy in front terminates TLS and sets X-Forwarded-Proto).
    if (this.env.NODE_ENV === "production" && !req.secure) throw apiError(403, "HTTPS_REQUIRED", "Use HTTPS to call the API");

    const ip = req.ip ?? "unknown";
    const header = req.headers.authorization;
    const parsed = parseApiKey(typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7).trim() : undefined);
    const fail = () => {
      if (!badKeyLimiter.allow(ip, 30).ok) return apiError(429, "RATE_LIMITED", "Too many invalid API keys from this address. Try again later.");
      return apiError(401, "INVALID_API_KEY", "Missing, invalid, expired or revoked API key");
    };
    if (!parsed) throw fail();

    const cred = await this.prisma.integrationCredential.findUnique({
      where: { keyPrefix: parsed.prefix },
      include: { integration: { select: { id: true, ownerId: true, status: true, environment: true, rateLimitPerMinute: true, owner: { select: { banned: true } } } } },
    });
    const now = new Date();
    if (!cred || !safeEqualHex(cred.keyHash, sha256(parsed.key)) || cred.revokedAt || (cred.expiresAt && cred.expiresAt <= now)) throw fail();
    const integration = cred.integration;
    if (integration.status === "REVOKED") throw fail();
    if (integration.status === "SUSPENDED" || integration.owner.banned) throw apiError(403, "INTEGRATION_SUSPENDED", "This integration is suspended. Contact support.");

    req.integration = { id: integration.id, ownerId: integration.ownerId, environment: integration.environment, credentialId: cred.id, scopes: cred.scopes };

    const limit = keyLimiter.allow(cred.id, integration.rateLimitPerMinute);
    if (!limit.ok) {
      res.setHeader("Retry-After", String(limit.retryAfter));
      throw apiError(429, "RATE_LIMITED", `Rate limit of ${integration.rateLimitPerMinute} requests per minute exceeded`);
    }

    const required = this.reflector.getAllAndOverride<ApiScope[] | undefined>(SCOPES_KEY, [context.getHandler(), context.getClass()]) ?? [];
    const missing = required.filter((s) => !cred.scopes.includes(s));
    if (missing.length) throw apiError(403, "INSUFFICIENT_SCOPE", `This key lacks the scope: ${missing.join(", ")}`, { requiredScopes: required });

    if (!cred.lastUsedAt || now.getTime() - cred.lastUsedAt.getTime() > 60_000) {
      void this.prisma.integrationCredential.update({ where: { id: cred.id }, data: { lastUsedAt: now } }).catch(() => undefined);
    }
    return true;
  }
}

/**
 * Idempotency-Key support for POST/PUT: the first response for a key is stored and replayed for
 * repeats with the same body; the same key with a different body is rejected.
 */
@Injectable()
export class IdempotencyService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async run<T>(integrationId: string, key: string | undefined, body: unknown, fn: () => Promise<{ status: number; body: T }>): Promise<{ status: number; body: T; replayed: boolean }> {
    if (!key) return { ...(await fn()), replayed: false };
    if (!/^[\w.:\-]{1,120}$/.test(key)) throw apiError(400, "INVALID_IDEMPOTENCY_KEY", "Idempotency-Key must be 1-120 letters, digits or . : - _");
    const requestHash = createHash("sha256").update(JSON.stringify(body ?? null)).digest("hex");
    const existing = await this.prisma.idempotencyRecord.findUnique({ where: { integrationId_key: { integrationId, key } } });
    if (existing) {
      if (existing.requestHash !== requestHash) throw apiError(422, "IDEMPOTENCY_KEY_REUSED", "This Idempotency-Key was used with a different request body");
      if (existing.statusCode === null) throw apiError(409, "IDEMPOTENCY_IN_PROGRESS", "A request with this Idempotency-Key is still being processed");
      return { status: existing.statusCode, body: existing.response as T, replayed: true };
    }
    try {
      await this.prisma.idempotencyRecord.create({ data: { integrationId, key, requestHash } });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw apiError(409, "IDEMPOTENCY_IN_PROGRESS", "A request with this Idempotency-Key is still being processed");
      throw e;
    }
    try {
      const result = await fn();
      await this.prisma.idempotencyRecord.update({
        where: { integrationId_key: { integrationId, key } },
        data: { statusCode: result.status, response: JSON.parse(JSON.stringify(result.body)) as Prisma.InputJsonValue },
      });
      return { ...result, replayed: false };
    } catch (e) {
      // Errors aren't stored: the client may fix the problem and retry with the same key.
      await this.prisma.idempotencyRecord.delete({ where: { integrationId_key: { integrationId, key } } }).catch(() => undefined);
      throw e;
    }
  }
}
