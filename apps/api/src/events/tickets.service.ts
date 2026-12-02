import { HttpException, HttpStatus, Inject, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import type { DeveloperIntegration, ExternalTicket, Prisma, PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { SecretBox } from "./crypto.js";
import { TICKET_STATUSES, type TicketStatus, type TicketView } from "./eligibility.js";
import { OutboundError, safeFetch, UnsafeUrlError } from "./safe-fetch.js";

// ── Schemas ──────────────────────────────────────────────────────

const id = z.string().trim().min(1).max(120).regex(/^[\w.:@\-/]+$/, "Use letters, digits and . : @ - _ /");
const shortText = z.string().trim().max(200);
const status = z
  .string()
  .transform((s) => s.trim().toUpperCase().replace(/[\s-]+/g, "_"))
  .pipe(z.enum(TICKET_STATUSES));

export const SYNC_EVENTS = [
  "ticket.created",
  "ticket.updated",
  "ticket.transferred",
  "ticket.cancelled",
  "ticket.refunded",
  "ticket.revoked",
  "ticket.category_changed",
] as const;

const attendee = z.object({ name: shortText.optional(), role: shortText.optional(), organization: shortText.optional() }).strip();

export const ticketRecord = z.object({
  externalEventId: id,
  externalTicketId: id,
  event: z.enum(SYNC_EVENTS).optional(),
  status,
  categoryId: id.optional(),
  categoryName: shortText.optional(),
  attendee: attendee.optional(),
  /** Organizer-defined attributes; only keys allowed on the integration are kept. */
  attributes: z.record(z.string().max(40), z.union([z.string(), z.number(), z.boolean()])).optional(),
  validFrom: z.iso.datetime({ offset: true }).optional(),
  validUntil: z.iso.datetime({ offset: true }).optional(),
  /** Monotonic per ticket (a row version or a Unix-millisecond timestamp). Older versions are ignored. */
  version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  /** For "ticket.transferred": the replacement ticket issued to the new holder. */
  transferredTo: z.object({ externalTicketId: id, attendee: attendee.optional() }).optional(),
});
export type TicketRecord = z.infer<typeof ticketRecord>;

export const ticketPutBody = ticketRecord.omit({ externalTicketId: true });
export const ticketBatchBody = z.object({ tickets: z.array(ticketRecord).min(1).max(500) });
export const ticketRevokeBody = z.object({
  externalEventId: id,
  reason: z.enum(["REVOKED", "CANCELLED", "REFUNDED"]).default("REVOKED"),
  version: z.number().int().min(1).optional(),
});
export const ticketRef = z.object({ externalEventId: id, externalTicketId: id });

const jsonPath = z.string().regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+){0,7}$/, "Use a dotted path such as data.ticket.status");

export const verificationConfigInput = z.object({
  baseUrl: z.string().trim().max(500),
  verifyPath: z.string().trim().regex(/^\/[^\s?#]*$/).max(300).default("/"),
  authType: z.enum(["bearer", "header", "none"]).default("bearer"),
  authHeaderName: z.string().regex(/^[A-Za-z0-9-]{1,60}$/).optional(),
  /** Write-only; omit to keep the stored secret. */
  secret: z.string().min(8).max(500).optional(),
  timeoutMs: z.number().int().min(500).max(10_000).default(4000),
  retries: z.number().int().min(0).max(2).default(1),
  mapping: z.object({
    status: jsonPath,
    eventId: jsonPath.optional(),
    ticketId: jsonPath.optional(),
    categoryId: jsonPath.optional(),
    categoryName: jsonPath.optional(),
    name: jsonPath.optional(),
    role: jsonPath.optional(),
    organization: jsonPath.optional(),
    validFrom: jsonPath.optional(),
    validUntil: jsonPath.optional(),
    attributes: z.record(z.string().regex(/^[A-Za-z0-9_]{1,40}$/), jsonPath).optional(),
  }),
  /** Provider status values → ours, e.g. { "active": "VALID", "void": "REVOKED" }. Unmapped values are upper-cased. */
  statusMap: z.record(z.string().max(60), z.enum(TICKET_STATUSES)).default({}),
});
export type VerificationConfigInput = z.infer<typeof verificationConfigInput>;
export type VerificationConfig = Omit<VerificationConfigInput, "secret"> & { secretEnc?: string };

// ── Helpers ──────────────────────────────────────────────────────

export function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

const str = (v: unknown, max = 200): string | undefined =>
  typeof v === "string" ? v.trim().slice(0, max) || undefined : typeof v === "number" || typeof v === "boolean" ? String(v) : undefined;

function cleanAttributes(raw: Record<string, unknown> | undefined, allowed: string[]): Record<string, string> | undefined {
  if (!raw) return undefined;
  const out: Record<string, string> = {};
  for (const key of allowed) {
    const v = str(raw[key]);
    if (v !== undefined) out[key] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export function toTicketView(t: ExternalTicket): TicketView & { id: string } {
  const attrs = (t.verifiedAttributes ?? {}) as TicketView["attributes"];
  return {
    id: t.id,
    integrationId: t.integrationId,
    externalEventId: t.externalEventId,
    externalTicketId: t.externalTicketId,
    categoryId: t.categoryId,
    categoryName: t.categoryName,
    status: t.status as TicketStatus,
    validFrom: t.validFrom,
    validUntil: t.validUntil,
    attributes: attrs,
  };
}

export class ProviderUnavailableError extends HttpException {
  constructor(detail: string) {
    super(
      { statusCode: 503, code: "PROVIDER_UNAVAILABLE", message: "The ticketing system couldn't be reached to verify this ticket. Please try again shortly.", detail },
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}

export type Resolution = { ticket: (TicketView & { id: string }) | null; via: "provider" | "sync" | "cache" };
type IntegrationRow = Pick<DeveloperIntegration, "id" | "integrationType" | "verificationConfiguration" | "allowedAttributeKeys" | "freshnessSeconds">;

@Injectable()
export class TicketsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
    private readonly box: SecretBox,
  ) {}

  /** Test hook: replaces the outbound HTTP client. */
  fetcher = safeFetch;

  get allowPrivateNetwork(): boolean {
    return this.env.INTEGRATION_ALLOW_PRIVATE_NETWORK;
  }

  // ── Synchronization (Method B) ────────────────────────────────

  private dataFor(integration: IntegrationRow, r: { status: TicketStatus; categoryId?: string; categoryName?: string; attendee?: TicketRecord["attendee"]; attributes?: TicketRecord["attributes"]; validFrom?: string; validUntil?: string }) {
    const attrs = { ...r.attendee, attributes: cleanAttributes(r.attributes, integration.allowedAttributeKeys) };
    return {
      status: r.status,
      categoryId: r.categoryId ?? null,
      categoryName: r.categoryName ?? null,
      verifiedAttributes: JSON.parse(JSON.stringify(attrs)) as Prisma.InputJsonValue,
      validFrom: r.validFrom ? new Date(r.validFrom) : null,
      validUntil: r.validUntil ? new Date(r.validUntil) : null,
    };
  }

  /**
   * Applies one ticket record. Replay-safe: a record whose version isn't newer than the stored one
   * changes nothing, so retried, duplicated or out-of-order deliveries can't roll a ticket back.
   */
  async upsert(integration: IntegrationRow, r: TicketRecord): Promise<{ externalTicketId: string; result: "created" | "updated" | "stale"; status: TicketStatus }> {
    const where = { integrationId_externalEventId_externalTicketId: { integrationId: integration.id, externalEventId: r.externalEventId, externalTicketId: r.externalTicketId } };
    const transferring = r.event === "ticket.transferred" && r.transferredTo && r.transferredTo.externalTicketId !== r.externalTicketId;
    const effective: TicketStatus = transferring ? "TRANSFERRED" : r.event === "ticket.cancelled" ? "CANCELLED" : r.event === "ticket.refunded" ? "REFUNDED" : r.event === "ticket.revoked" ? "REVOKED" : r.status;
    const data = { ...this.dataFor(integration, { ...r, status: effective }), source: "SYNC" as const, sourceVersion: BigInt(r.version), sourceUpdatedAt: new Date(), lastVerifiedAt: new Date() };

    let result: "created" | "updated" | "stale";
    const { count } = await this.prisma.externalTicket.updateMany({ where: { ...where.integrationId_externalEventId_externalTicketId, sourceVersion: { lt: BigInt(r.version) } }, data });
    if (count === 1) result = "updated";
    else {
      try {
        await this.prisma.externalTicket.create({ data: { integrationId: integration.id, externalEventId: r.externalEventId, externalTicketId: r.externalTicketId, ...data } });
        result = "created";
      } catch (e) {
        if ((e as { code?: string }).code !== "P2002") throw e;
        // Exists with an equal or newer version (or a concurrent writer won): keep what's stored.
        const again = await this.prisma.externalTicket.updateMany({ where: { ...where.integrationId_externalEventId_externalTicketId, sourceVersion: { lt: BigInt(r.version) } }, data });
        result = again.count === 1 ? "updated" : "stale";
      }
    }

    if (transferring && result !== "stale") {
      await this.upsert(integration, {
        externalEventId: r.externalEventId,
        externalTicketId: r.transferredTo!.externalTicketId,
        event: "ticket.created",
        status: "VALID",
        categoryId: r.categoryId,
        categoryName: r.categoryName,
        attendee: r.transferredTo!.attendee,
        attributes: r.attributes,
        validFrom: r.validFrom,
        validUntil: r.validUntil,
        version: r.version,
      });
    }
    const row = await this.prisma.externalTicket.findUniqueOrThrow({ where, select: { status: true } });
    return { externalTicketId: r.externalTicketId, result, status: row.status as TicketStatus };
  }

  async revoke(integration: IntegrationRow, externalTicketId: string, body: z.infer<typeof ticketRevokeBody>) {
    const where = { integrationId: integration.id, externalEventId: body.externalEventId, externalTicketId };
    const current = await this.prisma.externalTicket.findFirst({ where, select: { sourceVersion: true } });
    if (!current) throw new NotFoundException({ code: "TICKET_NOT_FOUND", message: "Ticket not found" });
    const version = body.version !== undefined ? BigInt(body.version) : current.sourceVersion + 1n;
    const { count } = await this.prisma.externalTicket.updateMany({
      where: { ...where, sourceVersion: { lt: version } },
      data: { status: body.reason, sourceVersion: version, sourceUpdatedAt: new Date() },
    });
    const row = await this.prisma.externalTicket.findFirstOrThrow({ where, select: { status: true } });
    return { externalTicketId, result: count === 1 ? "updated" : "stale", status: row.status };
  }

  // ── Provider verification (Method A) ──────────────────────────

  config(integration: Pick<DeveloperIntegration, "verificationConfiguration">): VerificationConfig | null {
    const raw = integration.verificationConfiguration as Record<string, unknown> | null;
    if (!raw || typeof raw.baseUrl !== "string" || !raw.baseUrl) return null;
    const parsed = verificationConfigInput.omit({ secret: true }).safeParse(raw);
    return parsed.success ? { ...parsed.data, secretEnc: typeof raw.secretEnc === "string" ? raw.secretEnc : undefined } : null;
  }

  /** Calls the provider and normalizes its answer. Throws ProviderUnavailableError on outages. */
  async verifyWithProvider(integration: IntegrationRow, externalEventId: string, externalTicketId: string): Promise<(TicketView & { id: string }) | null> {
    const cfg = this.config(integration);
    if (!cfg) throw new ProviderUnavailableError("Verification endpoint not configured");
    const headers: Record<string, string> = { Accept: "application/json" };
    if (cfg.authType !== "none" && cfg.secretEnc) {
      const secret = this.box.decrypt(cfg.secretEnc);
      if (cfg.authType === "bearer") headers.Authorization = `Bearer ${secret}`;
      else headers[cfg.authHeaderName ?? "X-Api-Key"] = secret;
    }
    const url = `${cfg.baseUrl.replace(/\/+$/, "")}${cfg.verifyPath === "/" ? "" : cfg.verifyPath}`;
    const body = JSON.stringify({ externalEventId, externalTicketId });

    let response: { status: number; body: string } | null = null;
    let lastError = "";
    for (let attempt = 0; attempt <= cfg.retries; attempt++) {
      try {
        response = await this.fetcher(url, { method: "POST", headers, body, timeoutMs: cfg.timeoutMs, allowPrivateNetwork: this.allowPrivateNetwork });
        if (response.status >= 500) {
          lastError = `HTTP ${response.status}`;
          response = null;
        } else break;
      } catch (e) {
        if (e instanceof UnsafeUrlError) throw new ProviderUnavailableError(e.message);
        lastError = e instanceof OutboundError ? `${e.kind}: ${e.message}` : (e as Error).message;
      }
      if (attempt < cfg.retries) await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
    }
    if (!response) throw new ProviderUnavailableError(lastError || "No response");
    if (response.status === 404) return null;
    if (response.status < 200 || response.status >= 300) throw new ProviderUnavailableError(`HTTP ${response.status}`);

    let json: unknown;
    try {
      json = JSON.parse(response.body);
    } catch {
      throw new ProviderUnavailableError("Response was not JSON");
    }
    const m = cfg.mapping;
    const rawStatus = str(getPath(json, m.status), 60);
    if (!rawStatus) throw new ProviderUnavailableError(`Response has no status at "${m.status}"`);
    const mapped = cfg.statusMap[rawStatus] ?? cfg.statusMap[rawStatus.toLowerCase()] ?? rawStatus.toUpperCase().replace(/[\s-]+/g, "_");
    const parsedStatus = z.enum(TICKET_STATUSES).safeParse(mapped);
    if (!parsedStatus.success) throw new ProviderUnavailableError(`Unknown ticket status "${rawStatus}"`);

    // The provider must confirm the identity we asked about; a mismatch is treated as "not this ticket".
    const eventId = m.eventId ? str(getPath(json, m.eventId), 120) : externalEventId;
    const ticketId = m.ticketId ? str(getPath(json, m.ticketId), 120) : externalTicketId;
    if (ticketId !== externalTicketId) return null;

    const date = (p?: string) => {
      const v = p ? str(getPath(json, p), 60) : undefined;
      const d = v ? new Date(v) : null;
      return d && !Number.isNaN(d.getTime()) ? d.toISOString() : undefined;
    };
    const attributes = m.attributes ? Object.fromEntries(Object.entries(m.attributes).map(([k, p]) => [k, getPath(json, p)])) : undefined;
    const data = this.dataFor(integration, {
      status: parsedStatus.data,
      categoryId: m.categoryId ? str(getPath(json, m.categoryId), 120) : undefined,
      categoryName: m.categoryName ? str(getPath(json, m.categoryName)) : undefined,
      attendee: { name: m.name ? str(getPath(json, m.name)) : undefined, role: m.role ? str(getPath(json, m.role)) : undefined, organization: m.organization ? str(getPath(json, m.organization)) : undefined },
      attributes: attributes as Record<string, string> | undefined,
      validFrom: date(m.validFrom),
      validUntil: date(m.validUntil),
    });

    // Stored under the event the provider reported, so a ticket for another event can't pass as this one.
    const key = { integrationId: integration.id, externalEventId: eventId ?? "", externalTicketId };
    const row = await this.prisma.externalTicket.upsert({
      where: { integrationId_externalEventId_externalTicketId: key },
      create: { ...key, ...data, source: "VERIFICATION_API", lastVerifiedAt: new Date() },
      update: { ...data, source: "VERIFICATION_API", lastVerifiedAt: new Date() },
    });
    return toTicketView(row);
  }

  /**
   * Finds the trusted record for a ticket. Fails closed: when the provider can't be reached and no
   * sufficiently fresh record exists, ProviderUnavailableError is thrown and nothing is authorized.
   */
  async resolve(integration: IntegrationRow, externalEventId: string, externalTicketId: string): Promise<Resolution> {
    const stored = await this.prisma.externalTicket.findUnique({
      where: { integrationId_externalEventId_externalTicketId: { integrationId: integration.id, externalEventId, externalTicketId } },
    });
    if (integration.integrationType === "TICKET_SYNC") {
      return { ticket: stored && stored.source === "SYNC" ? toTicketView(stored) : null, via: "sync" };
    }
    try {
      // May belong to another event than the one asked about; callers treat that as WRONG_EVENT.
      return { ticket: await this.verifyWithProvider(integration, externalEventId, externalTicketId), via: "provider" };
    } catch (e) {
      if (!(e instanceof ProviderUnavailableError)) throw e;
      if (stored) {
        const fresh = Date.now() - stored.lastVerifiedAt.getTime() <= integration.freshnessSeconds * 1000;
        if ((integration.integrationType === "HYBRID" && stored.source === "SYNC") || (stored.source === "VERIFICATION_API" && fresh)) {
          return { ticket: toTicketView(stored), via: stored.source === "SYNC" ? "sync" : "cache" };
        }
      }
      throw e;
    }
  }

  async log(entry: {
    integrationId?: string | null;
    campaignId?: string | null;
    action: string;
    externalEventId?: string | null;
    externalTicketId?: string | null;
    outcome: "ALLOWED" | "DENIED" | "ERROR";
    reasonCode: string;
  }) {
    await this.prisma.ticketVerificationLog.create({
      data: {
        integrationId: entry.integrationId ?? null,
        campaignId: entry.campaignId ?? null,
        action: entry.action,
        externalEventId: entry.externalEventId?.slice(0, 120) ?? null,
        externalTicketId: entry.externalTicketId?.slice(0, 120) ?? null,
        outcome: entry.outcome,
        reasonCode: entry.reasonCode,
      },
    });
  }

  /** Validates and encrypts a verification config from the organizer. */
  prepareConfig(input: VerificationConfigInput, previous: VerificationConfig | null): Prisma.InputJsonValue {
    const { secret, ...rest } = input;
    const secretEnc = secret ? this.box.encrypt(secret) : previous?.secretEnc;
    if (rest.authType !== "none" && !secretEnc) throw new UnprocessableEntityException({ message: "Enter the credential we should send to your verification endpoint", fieldErrors: { secret: "Required" } });
    return JSON.parse(JSON.stringify({ ...rest, ...(secretEnc ? { secretEnc } : {}) })) as Prisma.InputJsonValue;
  }
}
