import { randomBytes } from "node:crypto";
import { Inject, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedRequest } from "../auth/auth.types.js";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { API_SCOPES } from "./api-key.guard.js";
import { generateApiKey, SecretBox } from "./crypto.js";
import { evaluateEligibility, REASON_MESSAGES, type RuleView } from "./eligibility.js";
import { checkUrlShape, UnsafeUrlError } from "./safe-fetch.js";
import { SANDBOX_FIXTURES } from "./sandbox-fixtures.js";
import { ProviderUnavailableError, TicketsService, verificationConfigInput } from "./tickets.service.js";
import { WEBHOOK_EVENTS, WebhooksService } from "./webhooks.service.js";

const scopes = z.array(z.enum(API_SCOPES)).min(1).max(API_SCOPES.length);
const DEFAULT_SCOPES = ["campaigns:read", "tickets:verify", "tickets:sync", "posters:generate", "posters:read"];

export const createIntegrationBody = z.object({
  name: z.string().trim().min(2).max(80),
  environment: z.enum(["LIVE", "SANDBOX"]).default("SANDBOX"),
  integrationType: z.enum(["TICKET_SYNC", "VERIFICATION_API", "HYBRID"]).default("TICKET_SYNC"),
  scopes: scopes.optional(),
});
export const updateIntegrationBody = z
  .object({
    name: z.string().trim().min(2).max(80),
    integrationType: z.enum(["TICKET_SYNC", "VERIFICATION_API", "HYBRID"]),
    allowedAttributeKeys: z.array(z.string().regex(/^[A-Za-z0-9_]{1,40}$/)).max(20),
    freshnessSeconds: z.number().int().min(0).max(7 * 24 * 3600),
  })
  .partial();
export const rotateKeyBody = z.object({
  /** Minutes the old key keeps working, so deployments can switch over (0 = immediately). */
  graceMinutes: z.number().int().min(0).max(7 * 24 * 60).default(0),
  scopes: scopes.optional(),
});
export const createKeyBody = z.object({ scopes: scopes.default(DEFAULT_SCOPES as z.infer<typeof scopes>), expiresAt: z.iso.datetime({ offset: true }).optional() });
export const webhookBody = z.object({ url: z.string().trim().max(500).nullable(), events: z.array(z.enum(WEBHOOK_EVENTS)).max(WEBHOOK_EVENTS.length).default([...WEBHOOK_EVENTS]) });
export const testVerificationBody = z.object({
  externalEventId: z.string().trim().min(1).max(120),
  externalTicketId: z.string().trim().min(1).max(120),
  campaignId: z.uuid().optional(),
});
export const adminIntegrationBody = z
  .object({
    status: z.enum(["ACTIVE", "SUSPENDED"]),
    suspendedReason: z.string().trim().max(300).nullable(),
    rateLimitPerMinute: z.number().int().min(1).max(10_000),
  })
  .partial();
export const adminRevokeKeyBody = z.object({ reason: z.string().trim().min(3).max(300) });

@Injectable()
export class IntegrationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
    private readonly tickets: TicketsService,
    private readonly webhooks: WebhooksService,
    private readonly box: SecretBox,
  ) {}

  private async owned(ownerId: string, id: string) {
    const i = z.uuid().safeParse(id).success ? await this.prisma.developerIntegration.findFirst({ where: { id, ownerId } }) : null;
    if (!i) throw new NotFoundException("Integration not found");
    return i;
  }

  private record(actorId: string, action: string, id: string, metadata: Prisma.InputJsonValue, req?: AuthenticatedRequest) {
    return this.audit.record({ actorId, action, resourceType: "integration", resourceId: id, metadata, request: req });
  }

  private async issueKey(integrationId: string, env: "LIVE" | "SANDBOX", keyScopes: string[], expiresAt?: Date | null) {
    const k = generateApiKey(env);
    const cred = await this.prisma.integrationCredential.create({
      data: { integrationId, keyPrefix: k.prefix, keyHash: k.hash, scopes: keyScopes, expiresAt: expiresAt ?? null },
      select: { id: true, keyPrefix: true, scopes: true, expiresAt: true, createdAt: true },
    });
    // The full key is returned exactly once and never stored.
    return { ...cred, key: k.key };
  }

  async create(ownerId: string, input: z.infer<typeof createIntegrationBody>, req?: AuthenticatedRequest) {
    const count = await this.prisma.developerIntegration.count({ where: { ownerId, status: { not: "REVOKED" } } });
    if (count >= 20) throw new UnprocessableEntityException("You can have up to 20 integrations.");
    const i = await this.prisma.developerIntegration.create({
      data: { ownerId, name: input.name, environment: input.environment, integrationType: input.integrationType },
    });
    const apiKey = await this.issueKey(i.id, i.environment, input.scopes ?? DEFAULT_SCOPES);
    await this.record(ownerId, "integration.create", i.id, { environment: i.environment, type: i.integrationType, keyPrefix: apiKey.keyPrefix }, req);
    return { integration: await this.get(ownerId, i.id), apiKey };
  }

  async list(ownerId: string) {
    const rows = await this.prisma.developerIntegration.findMany({
      where: { ownerId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        status: true,
        environment: true,
        integrationType: true,
        webhookUrl: true,
        createdAt: true,
        _count: { select: { tickets: true, credentials: { where: { revokedAt: null } } } },
      },
    });
    return { data: rows };
  }

  async get(ownerId: string, id: string) {
    const i = await this.owned(ownerId, id);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [credentials, ticketCount, outcomes, posters, campaigns] = await Promise.all([
      this.prisma.integrationCredential.findMany({
        where: { integrationId: id },
        orderBy: { createdAt: "desc" },
        select: { id: true, keyPrefix: true, scopes: true, expiresAt: true, revokedAt: true, revokedReason: true, lastUsedAt: true, createdAt: true },
      }),
      this.prisma.externalTicket.count({ where: { integrationId: id } }),
      this.prisma.ticketVerificationLog.groupBy({ by: ["outcome"], where: { integrationId: id, createdAt: { gte: since } }, _count: true }),
      this.prisma.campaignTicketParticipation.count({ where: { integrationId: id, participation: { status: "FINALIZED" } } }),
      this.prisma.eventCampaign.findMany({
        where: { ownerId, eligibilityRule: { allowedIntegrationIds: { has: id } } },
        select: { id: true, name: true, status: true, eligibilityRule: { select: { accessMode: true } } },
      }),
    ]);
    const cfg = this.tickets.config(i);
    const { secretEnc, ...publicCfg } = cfg ?? ({} as Record<string, unknown>);
    return {
      id: i.id,
      name: i.name,
      status: i.status,
      suspendedReason: i.suspendedReason,
      environment: i.environment,
      integrationType: i.integrationType,
      allowedAttributeKeys: i.allowedAttributeKeys,
      freshnessSeconds: i.freshnessSeconds,
      rateLimitPerMinute: i.rateLimitPerMinute,
      verification: cfg ? { ...publicCfg, hasSecret: !!secretEnc } : null,
      webhook: { url: i.webhookUrl, events: i.webhookEvents, hasSecret: !!i.webhookSecretEnc },
      credentials: credentials.map((c) => ({ ...c, active: !c.revokedAt && (!c.expiresAt || c.expiresAt > new Date()) })),
      campaigns: campaigns.map((c) => ({ id: c.id, name: c.name, status: c.status, accessMode: c.eligibilityRule?.accessMode ?? "PUBLIC" })),
      stats: {
        tickets: ticketCount,
        postersFinalized: posters,
        allowed24h: outcomes.find((o) => o.outcome === "ALLOWED")?._count ?? 0,
        denied24h: outcomes.find((o) => o.outcome === "DENIED")?._count ?? 0,
        errors24h: outcomes.find((o) => o.outcome === "ERROR")?._count ?? 0,
      },
      createdAt: i.createdAt,
    };
  }

  async update(ownerId: string, id: string, input: z.infer<typeof updateIntegrationBody>, req?: AuthenticatedRequest) {
    const i = await this.owned(ownerId, id);
    if (i.status === "REVOKED") throw new UnprocessableEntityException("This integration was revoked.");
    await this.prisma.developerIntegration.update({ where: { id }, data: input });
    await this.record(ownerId, "integration.update", id, input as Prisma.InputJsonValue, req);
    return this.get(ownerId, id);
  }

  async setVerification(ownerId: string, id: string, raw: unknown, req?: AuthenticatedRequest) {
    const i = await this.owned(ownerId, id);
    const parsed = verificationConfigInput.safeParse(raw);
    if (!parsed.success) throw new UnprocessableEntityException({ message: "Check the verification settings", issues: parsed.error.issues.map((x) => ({ path: x.path.join("."), message: x.message })) });
    try {
      checkUrlShape(parsed.data.baseUrl, this.env.INTEGRATION_ALLOW_PRIVATE_NETWORK);
    } catch (e) {
      throw new UnprocessableEntityException({ message: (e as UnsafeUrlError).message, fieldErrors: { baseUrl: (e as UnsafeUrlError).message } });
    }
    const config = this.tickets.prepareConfig(parsed.data, this.tickets.config(i));
    await this.prisma.developerIntegration.update({ where: { id }, data: { verificationConfiguration: config } });
    await this.record(ownerId, "integration.verification.update", id, { baseUrl: parsed.data.baseUrl, secretChanged: !!parsed.data.secret }, req);
    return this.get(ownerId, id);
  }

  async setWebhook(ownerId: string, id: string, input: z.infer<typeof webhookBody>, req?: AuthenticatedRequest) {
    const i = await this.owned(ownerId, id);
    if (input.url) {
      try {
        checkUrlShape(input.url, this.env.INTEGRATION_ALLOW_PRIVATE_NETWORK);
      } catch (e) {
        throw new UnprocessableEntityException({ message: (e as UnsafeUrlError).message, fieldErrors: { url: (e as UnsafeUrlError).message } });
      }
    }
    // A signing secret is created with the first endpoint and shown once.
    const secret = input.url && !i.webhookSecretEnc ? `whsec_${randomBytes(24).toString("base64url")}` : null;
    await this.prisma.developerIntegration.update({
      where: { id },
      data: { webhookUrl: input.url, webhookEvents: input.events, ...(secret ? { webhookSecretEnc: this.box.encrypt(secret) } : {}) },
    });
    await this.record(ownerId, "integration.webhook.update", id, { url: input.url, events: input.events }, req);
    return { integration: await this.get(ownerId, id), signingSecret: secret };
  }

  async rotateWebhookSecret(ownerId: string, id: string, req?: AuthenticatedRequest) {
    await this.owned(ownerId, id);
    const secret = `whsec_${randomBytes(24).toString("base64url")}`;
    await this.prisma.developerIntegration.update({ where: { id }, data: { webhookSecretEnc: this.box.encrypt(secret) } });
    await this.record(ownerId, "integration.webhook.rotate_secret", id, {}, req);
    return { signingSecret: secret };
  }

  /** New key; existing active keys stop working now or after a grace period. */
  async rotateKey(ownerId: string, id: string, input: z.infer<typeof rotateKeyBody>, req?: AuthenticatedRequest) {
    const i = await this.owned(ownerId, id);
    if (i.status !== "ACTIVE") throw new UnprocessableEntityException("Keys can only be rotated on an active integration.");
    const active = await this.prisma.integrationCredential.findMany({ where: { integrationId: id, revokedAt: null }, orderBy: { createdAt: "desc" } });
    const keyScopes = input.scopes ?? active[0]?.scopes ?? DEFAULT_SCOPES;
    const now = new Date();
    if (input.graceMinutes === 0) {
      await this.prisma.integrationCredential.updateMany({ where: { integrationId: id, revokedAt: null }, data: { revokedAt: now, revokedReason: "Rotated" } });
    } else {
      const until = new Date(now.getTime() + input.graceMinutes * 60_000);
      for (const c of active) {
        if (!c.expiresAt || c.expiresAt > until) await this.prisma.integrationCredential.update({ where: { id: c.id }, data: { expiresAt: until } });
      }
    }
    const apiKey = await this.issueKey(id, i.environment, keyScopes);
    await this.record(ownerId, "integration.key.rotate", id, { newPrefix: apiKey.keyPrefix, graceMinutes: input.graceMinutes, retired: active.map((c) => c.keyPrefix) }, req);
    return { apiKey };
  }

  async createKey(ownerId: string, id: string, input: z.infer<typeof createKeyBody>, req?: AuthenticatedRequest) {
    const i = await this.owned(ownerId, id);
    if (i.status !== "ACTIVE") throw new UnprocessableEntityException("Keys can only be created on an active integration.");
    const apiKey = await this.issueKey(id, i.environment, input.scopes, input.expiresAt ? new Date(input.expiresAt) : null);
    await this.record(ownerId, "integration.key.create", id, { prefix: apiKey.keyPrefix, scopes: input.scopes }, req);
    return { apiKey };
  }

  async revokeKey(ownerId: string, id: string, credentialId: string, req?: AuthenticatedRequest) {
    await this.owned(ownerId, id);
    const { count } = await this.prisma.integrationCredential.updateMany({ where: { id: credentialId, integrationId: id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: "Revoked by owner" } });
    if (!count) throw new NotFoundException("Active key not found");
    await this.record(ownerId, "integration.key.revoke", id, { credentialId }, req);
    return { revoked: true };
  }

  /** Permanently disables the integration and all of its keys. Posters already created are kept. */
  async revoke(ownerId: string, id: string, req?: AuthenticatedRequest) {
    await this.owned(ownerId, id);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.developerIntegration.update({ where: { id }, data: { status: "REVOKED" } }),
      this.prisma.integrationCredential.updateMany({ where: { integrationId: id, revokedAt: null }, data: { revokedAt: now, revokedReason: "Integration revoked" } }),
    ]);
    await this.record(ownerId, "integration.revoke", id, {}, req);
    return { revoked: true };
  }

  /** Sandbox only: loads the documented test tickets (re-loading resets them to their documented state). */
  async loadFixtures(ownerId: string, id: string) {
    const i = await this.owned(ownerId, id);
    if (i.environment !== "SANDBOX") throw new UnprocessableEntityException("Test tickets can only be loaded into sandbox integrations.");
    const results = [];
    for (const { purpose: _purpose, ...t } of SANDBOX_FIXTURES) {
      // A fresh, higher version each time so the fixtures are restored even after tests changed them.
      results.push(await this.tickets.upsert(i, { ...t, version: Date.now() }));
    }
    return { data: results };
  }

  async tickets_(ownerId: string, id: string, q?: string) {
    await this.owned(ownerId, id);
    const rows = await this.prisma.externalTicket.findMany({
      where: { integrationId: id, ...(q ? { OR: [{ externalTicketId: { contains: q } }, { externalEventId: { contains: q } }] } : {}) },
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: { id: true, externalEventId: true, externalTicketId: true, categoryId: true, categoryName: true, status: true, source: true, sourceVersion: true, lastVerifiedAt: true, updatedAt: true },
    });
    // BigInt isn't JSON; versions stay well inside Number's safe range (Unix milliseconds).
    return { data: rows.map((r) => ({ ...r, sourceVersion: Number(r.sourceVersion) })) };
  }

  async logs(ownerId: string, id: string) {
    await this.owned(ownerId, id);
    return { data: await this.prisma.ticketVerificationLog.findMany({ where: { integrationId: id }, orderBy: { createdAt: "desc" }, take: 200 }) };
  }

  async deliveries(ownerId: string, id: string) {
    await this.owned(ownerId, id);
    return {
      data: await this.prisma.integrationWebhookDelivery.findMany({
        where: { integrationId: id },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, eventId: true, eventType: true, deliveryStatus: true, attemptCount: true, nextAttemptAt: true, lastAttemptAt: true, lastStatusCode: true, lastError: true, createdAt: true },
      }),
    };
  }

  async testWebhook(ownerId: string, id: string) {
    const i = await this.owned(ownerId, id);
    if (!i.webhookUrl) throw new UnprocessableEntityException("Add a webhook URL first.");
    return this.webhooks.sendTest(id);
  }

  /** Dashboard "Test ticket verification": the real verification path, logged as a test. */
  async testVerification(ownerId: string, id: string, input: z.infer<typeof testVerificationBody>) {
    const i = await this.owned(ownerId, id);
    let rule: RuleView | null = null;
    if (input.campaignId) {
      const c = await this.prisma.eventCampaign.findFirst({ where: { id: input.campaignId, ownerId }, include: { eligibilityRule: true } });
      if (!c) throw new NotFoundException("Campaign not found");
      rule = c.eligibilityRule as RuleView | null;
    }
    const base = { integrationId: id, campaignId: input.campaignId ?? null, action: "test", externalEventId: input.externalEventId, externalTicketId: input.externalTicketId };
    try {
      const { ticket, via } = await this.tickets.resolve(i, input.externalEventId, input.externalTicketId);
      if (!ticket) {
        await this.tickets.log({ ...base, outcome: "DENIED", reasonCode: "TICKET_NOT_FOUND" });
        return { found: false, via, eligible: false, reasonCode: "TICKET_NOT_FOUND", message: REASON_MESSAGES.TICKET_NOT_FOUND };
      }
      const result = ticket.externalEventId !== input.externalEventId ? ({ eligible: false, reason: "WRONG_EVENT" } as const) : input.campaignId ? evaluateEligibility(rule, ticket) : ({ eligible: true } as const);
      await this.tickets.log({ ...base, outcome: result.eligible ? "ALLOWED" : "DENIED", reasonCode: result.eligible ? "OK" : result.reason });
      return {
        found: true,
        via,
        ticket: { externalEventId: ticket.externalEventId, categoryId: ticket.categoryId, categoryName: ticket.categoryName, status: ticket.status, attendee: ticket.attributes },
        eligible: result.eligible,
        ...(result.eligible ? {} : { reasonCode: result.reason, message: REASON_MESSAGES[result.reason] }),
      };
    } catch (e) {
      if (!(e instanceof ProviderUnavailableError)) throw e;
      await this.tickets.log({ ...base, outcome: "ERROR", reasonCode: "PROVIDER_UNAVAILABLE" });
      return { found: false, via: "provider", eligible: false, reasonCode: "PROVIDER_UNAVAILABLE", message: (e.getResponse() as { detail?: string }).detail ?? "Provider unavailable" };
    }
  }

  // ── Platform admin ────────────────────────────────────────────

  async adminList() {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [rows, traffic, denials] = await Promise.all([
      this.prisma.developerIntegration.findMany({
        orderBy: { createdAt: "desc" },
        take: 500,
        select: {
          id: true,
          name: true,
          status: true,
          suspendedReason: true,
          environment: true,
          integrationType: true,
          rateLimitPerMinute: true,
          createdAt: true,
          owner: { select: { id: true, name: true, email: true } },
          credentials: { orderBy: { createdAt: "desc" }, select: { id: true, keyPrefix: true, scopes: true, revokedAt: true, expiresAt: true, lastUsedAt: true } },
          _count: { select: { tickets: true } },
        },
      }),
      this.prisma.apiRequestLog.groupBy({ by: ["integrationId"], where: { createdAt: { gte: since } }, _count: true }),
      this.prisma.ticketVerificationLog.groupBy({ by: ["integrationId"], where: { createdAt: { gte: since }, outcome: "DENIED" }, _count: true }),
    ]);
    return {
      data: rows.map((r) => ({
        ...r,
        requests24h: traffic.find((t) => t.integrationId === r.id)?._count ?? 0,
        denied24h: denials.find((d) => d.integrationId === r.id)?._count ?? 0,
      })),
    };
  }

  async adminUpdate(actorId: string, id: string, input: z.infer<typeof adminIntegrationBody>, req?: AuthenticatedRequest) {
    const i = await this.prisma.developerIntegration.findUnique({ where: { id } });
    if (!i) throw new NotFoundException("Integration not found");
    if (i.status === "REVOKED") throw new UnprocessableEntityException("Revoked integrations can't be changed.");
    await this.prisma.developerIntegration.update({ where: { id }, data: { ...input, ...(input.status === "ACTIVE" ? { suspendedReason: null } : {}) } });
    await this.record(actorId, "admin.integration.update", id, input as Prisma.InputJsonValue, req);
    return { ok: true };
  }

  async adminRevokeKey(actorId: string, credentialId: string, reason: string, req?: AuthenticatedRequest) {
    const c = await this.prisma.integrationCredential.findUnique({ where: { id: credentialId } });
    if (!c) throw new NotFoundException("Key not found");
    await this.prisma.integrationCredential.update({ where: { id: credentialId }, data: { revokedAt: c.revokedAt ?? new Date(), revokedReason: `Suspended by staff: ${reason}` } });
    await this.record(actorId, "admin.integration.key.revoke", c.integrationId, { credentialId, prefix: c.keyPrefix, reason }, req);
    return { revoked: true };
  }

  async adminOverview() {
    const now = Date.now();
    const day = new Date(now - 24 * 60 * 60 * 1000);
    const week = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const hour = new Date(now - 60 * 60 * 1000);
    const [byStatus, badKeysByIp, deniedByIntegration, reasons, hourly, finalizations, revisions, campaignsByMode, audit] = await Promise.all([
      this.prisma.apiRequestLog.groupBy({ by: ["statusCode"], where: { createdAt: { gte: day } }, _count: true }),
      this.prisma.apiRequestLog.groupBy({ by: ["ipAddress"], where: { createdAt: { gte: hour }, statusCode: 401 }, _count: true }),
      this.prisma.ticketVerificationLog.groupBy({ by: ["integrationId"], where: { createdAt: { gte: hour }, outcome: "DENIED" }, _count: true }),
      this.prisma.ticketVerificationLog.groupBy({ by: ["outcome", "reasonCode"], where: { createdAt: { gte: week } }, _count: true }),
      this.prisma.$queryRaw<{ hour: Date; requests: bigint; errors: bigint }[]>`
        SELECT date_trunc('hour', "createdAt") AS hour, count(*) AS requests, count(*) FILTER (WHERE "statusCode" >= 400) AS errors
        FROM "api_request_logs" WHERE "createdAt" >= ${day} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<{ day: Date; count: bigint }[]>`
        SELECT date_trunc('day', "createdAt") AS day, count(*) AS count FROM "campaign_usage_entries"
        WHERE "kind" = 'FINALIZATION' AND "createdAt" >= ${new Date(now - 14 * 24 * 60 * 60 * 1000)} GROUP BY 1 ORDER BY 1`,
      this.prisma.campaignParticipation.aggregate({ where: { renderCount: { gt: 1 } }, _sum: { renderCount: true }, _count: true }),
      this.prisma.$queryRaw<{ accessMode: string; campaigns: bigint; finalized: bigint }[]>`
        SELECT coalesce(r."accessMode"::text, 'PUBLIC') AS "accessMode", count(DISTINCT c."id") AS campaigns, coalesce(sum(c."usedCount"), 0) AS finalized
        FROM "event_campaigns" c LEFT JOIN "campaign_eligibility_rules" r ON r."campaignId" = c."id" GROUP BY 1`,
      this.prisma.auditLog.findMany({
        where: { resourceType: { in: ["integration", "event_campaign"] } },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, action: true, resourceType: true, resourceId: true, actorId: true, createdAt: true, metadata: true },
      }),
    ]);
    const alerts = [
      ...badKeysByIp.filter((b) => b._count >= 20).map((b) => ({ kind: "invalid_keys", detail: `${b._count} invalid API keys in the last hour`, ipAddress: b.ipAddress })),
      ...deniedByIntegration.filter((d) => d._count >= 50).map((d) => ({ kind: "denials", detail: `${d._count} denied ticket checks in the last hour`, integrationId: d.integrationId })),
    ];
    return {
      traffic: {
        byStatus: byStatus.map((s) => ({ statusCode: s.statusCode, count: s._count })),
        hourly: hourly.map((h) => ({ hour: h.hour, requests: Number(h.requests), errors: Number(h.errors) })),
      },
      verification: reasons.map((r) => ({ outcome: r.outcome, reasonCode: r.reasonCode, count: r._count })),
      alerts,
      rendering: {
        finalizationsByDay: finalizations.map((f) => ({ day: f.day, count: Number(f.count) })),
        revisedPosters: revisions._count,
        revisionRenders: (revisions._sum.renderCount ?? 0) - revisions._count,
      },
      campaignsByMode: campaignsByMode.map((c) => ({ accessMode: c.accessMode, campaigns: Number(c.campaigns), finalized: Number(c.finalized) })),
      audit,
    };
  }

  async adminLogs(outcome?: string) {
    const parsed = z.enum(["ALLOWED", "DENIED", "ERROR"]).optional().safeParse(outcome);
    return {
      data: await this.prisma.ticketVerificationLog.findMany({
        where: parsed.success && parsed.data ? { outcome: parsed.data } : {},
        orderBy: { createdAt: "desc" },
        take: 300,
        include: { integration: { select: { name: true } } },
      }),
    };
  }
}
