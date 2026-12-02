import { randomUUID } from "node:crypto";
import { Inject, Injectable, Logger, NotFoundException, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { SecretBox, signWebhook } from "./crypto.js";
import { OutboundError, safeFetch, UnsafeUrlError } from "./safe-fetch.js";

export const WEBHOOK_EVENTS = [
  "poster.finalized",
  "poster.render_failed",
  "campaign.capacity_low",
  "campaign.capacity_exhausted",
  "campaign.expired",
  "campaign.capacity_upgraded",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** Delay before attempt n+1 (n = attempts made so far). After the last one the delivery is EXHAUSTED. */
export const RETRY_SCHEDULE_MS = [0, 30_000, 2 * 60_000, 10 * 60_000, 60 * 60_000, 6 * 60 * 60_000];
const LEASE_MS = 60_000;

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Outbox: records webhook deliveries in the caller's transaction, so an event exists exactly when
 * the change it describes was committed. `dedupeKey` makes emitting idempotent.
 */
export async function enqueueWebhook(
  db: Db,
  input: { campaignId: string; type: WebhookEvent; dedupeKey: string; data: Record<string, unknown>; integrationId?: string | null },
): Promise<number> {
  const campaign = await db.eventCampaign.findUnique({
    where: { id: input.campaignId },
    select: { ownerId: true, eligibilityRule: { select: { allowedIntegrationIds: true } } },
  });
  if (!campaign) return 0;
  const allowed = campaign.eligibilityRule?.allowedIntegrationIds ?? [];
  const targets = await db.developerIntegration.findMany({
    where: {
      ownerId: campaign.ownerId,
      status: "ACTIVE",
      webhookUrl: { not: null },
      webhookEvents: { has: input.type },
      ...(input.integrationId ? { id: input.integrationId } : allowed.length ? { id: { in: allowed } } : {}),
    },
    select: { id: true },
  });
  if (targets.length === 0) return 0;
  const eventId = randomUUID();
  const createdAt = new Date();
  const payload = { id: eventId, type: input.type, createdAt: createdAt.toISOString(), data: { campaignId: input.campaignId, ...input.data } };
  const { count } = await db.integrationWebhookDelivery.createMany({
    data: targets.map((t) => ({
      integrationId: t.id,
      eventId,
      eventType: input.type,
      dedupeKey: input.dedupeKey,
      payload: payload as Prisma.InputJsonValue,
      nextAttemptAt: createdAt,
    })),
    skipDuplicates: true,
  });
  return count;
}

/** Capacity events after a change in used/total capacity (each fires once per capacity level). */
export async function enqueueCapacityEvents(db: Db, campaign: { id: string; capacity: number; usedCount: number; lowCapacityThreshold: number }) {
  const remaining = campaign.capacity - campaign.usedCount;
  const data = { capacity: campaign.capacity, used: campaign.usedCount, remaining };
  if (remaining <= 0) {
    await enqueueWebhook(db, { campaignId: campaign.id, type: "campaign.capacity_exhausted", dedupeKey: `capacity_exhausted:${campaign.capacity}`, data });
  } else if (remaining <= campaign.lowCapacityThreshold) {
    await enqueueWebhook(db, { campaignId: campaign.id, type: "campaign.capacity_low", dedupeKey: `capacity_low:${campaign.capacity}`, data });
  }
}

@Injectable()
export class WebhooksService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("Webhooks");
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  /** Test hook. */
  fetcher = safeFetch;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
    private readonly box: SecretBox,
  ) {}

  onModuleInit() {
    if (this.env.BACKGROUND_JOBS === "off" || this.env.NODE_ENV === "test") return;
    // In-process dispatcher. With several API instances, leases (nextAttemptAt) stop double sends.
    this.timer = setInterval(() => void this.tick(), 5000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.dispatchDue();
      await this.sweep();
    } catch (e) {
      this.log.error(`Webhook tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** Housekeeping: abandoned renders become retryable, expired campaigns notify once. */
  async sweep(now = new Date()) {
    await this.prisma.campaignParticipation.updateMany({
      where: { status: "RENDERING", renderStartedAt: { lt: new Date(now.getTime() - 5 * 60_000) } },
      data: { status: "FAILED", renderError: "RENDER_TIMEOUT", renderStartedAt: null },
    });
    await this.prisma.campaignParticipation.updateMany({
      where: { status: "FINALIZED", renderStartedAt: { lt: new Date(now.getTime() - 5 * 60_000) } },
      data: { renderStartedAt: null },
    });
    const expired = await this.prisma.eventCampaign.findMany({
      where: { endsAt: { lt: now }, expiredNotifiedAt: null, status: { in: ["ACTIVE", "PAUSED"] } },
      select: { id: true, endsAt: true, capacity: true, usedCount: true },
      take: 50,
    });
    for (const c of expired) {
      await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.eventCampaign.updateMany({ where: { id: c.id, expiredNotifiedAt: null }, data: { expiredNotifiedAt: now } });
        if (count) {
          await enqueueWebhook(tx, {
            campaignId: c.id,
            type: "campaign.expired",
            dedupeKey: "expired",
            data: { endsAt: c.endsAt!.toISOString(), capacity: c.capacity, used: c.usedCount },
          });
        }
      });
    }
  }

  /** Sends every due delivery once. Returns how many were attempted. */
  async dispatchDue(now = new Date(), limit = 25): Promise<number> {
    const due = await this.prisma.integrationWebhookDelivery.findMany({
      where: { deliveryStatus: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: "asc" },
      take: limit,
      select: { id: true, nextAttemptAt: true },
    });
    let attempted = 0;
    for (const d of due) {
      // Lease: only the instance that moves nextAttemptAt forward sends this attempt.
      const { count } = await this.prisma.integrationWebhookDelivery.updateMany({
        where: { id: d.id, nextAttemptAt: d.nextAttemptAt, deliveryStatus: { in: ["PENDING", "FAILED"] } },
        data: { nextAttemptAt: new Date(now.getTime() + LEASE_MS) },
      });
      if (count === 1) {
        await this.attempt(d.id, now);
        attempted++;
      }
    }
    return attempted;
  }

  private async attempt(id: string, now: Date) {
    const d = await this.prisma.integrationWebhookDelivery.findUniqueOrThrow({
      where: { id },
      include: { integration: { select: { webhookUrl: true, webhookSecretEnc: true, status: true } } },
    });
    const body = JSON.stringify(d.payload);
    let statusCode: number | null = null;
    let error: string | null = null;
    if (!d.integration.webhookUrl || !d.integration.webhookSecretEnc || d.integration.status !== "ACTIVE") {
      error = "Webhook endpoint removed or integration not active";
    } else {
      try {
        const secret = this.box.decrypt(d.integration.webhookSecretEnc);
        const res = await this.fetcher(d.integration.webhookUrl, {
          method: "POST",
          body,
          timeoutMs: 8000,
          maxBytes: 16 * 1024,
          allowPrivateNetwork: this.env.INTEGRATION_ALLOW_PRIVATE_NETWORK,
          headers: {
            "PryntKit-Signature": signWebhook(secret, body),
            "PryntKit-Event-Id": d.eventId,
            "PryntKit-Event-Type": d.eventType,
            "PryntKit-Delivery-Attempt": String(d.attemptCount + 1),
          },
        });
        statusCode = res.status;
        if (res.status < 200 || res.status >= 300) error = `HTTP ${res.status}`;
      } catch (e) {
        error = e instanceof OutboundError || e instanceof UnsafeUrlError ? e.message : `Delivery failed: ${(e as Error).message}`;
      }
    }
    const attempts = d.attemptCount + 1;
    const exhausted = error !== null && attempts >= RETRY_SCHEDULE_MS.length;
    await this.prisma.integrationWebhookDelivery.update({
      where: { id },
      data: {
        attemptCount: attempts,
        lastAttemptAt: now,
        lastStatusCode: statusCode,
        lastError: error?.slice(0, 500) ?? null,
        deliveryStatus: error === null ? "SUCCEEDED" : exhausted ? "EXHAUSTED" : "FAILED",
        nextAttemptAt: error === null || exhausted ? null : new Date(now.getTime() + RETRY_SCHEDULE_MS[attempts]!),
      },
    });
  }

  /** Replay: sends the same event (same id and payload) again; receivers de-duplicate by event id. */
  async replay(ownerId: string | null, deliveryId: string) {
    const d = await this.prisma.integrationWebhookDelivery.findFirst({
      where: { id: deliveryId, ...(ownerId ? { integration: { ownerId } } : {}) },
      select: { id: true },
    });
    if (!d) throw new NotFoundException("Delivery not found");
    await this.prisma.integrationWebhookDelivery.update({
      where: { id: d.id },
      data: { deliveryStatus: "PENDING", nextAttemptAt: new Date(), attemptCount: 0 },
    });
    return { queued: true };
  }

  /** A signed test event, so developers can check their receiver. */
  async sendTest(integrationId: string) {
    const eventId = randomUUID();
    await this.prisma.integrationWebhookDelivery.create({
      data: {
        integrationId,
        eventId,
        eventType: "webhook.test",
        dedupeKey: `test:${eventId}`,
        payload: { id: eventId, type: "webhook.test", createdAt: new Date().toISOString(), data: { message: "Test event from PryntKit" } },
        nextAttemptAt: new Date(),
      },
    });
    await this.dispatchDue(new Date(), 5);
    return this.prisma.integrationWebhookDelivery.findFirstOrThrow({
      where: { integrationId, eventId },
      select: { id: true, deliveryStatus: true, lastStatusCode: true, lastError: true },
    });
  }
}
