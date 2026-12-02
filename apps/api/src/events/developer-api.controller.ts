import { Body, Controller, Get, Headers, HttpCode, Param, Post, Put, Res, UseGuards } from "@nestjs/common";
import type { PrismaClient } from "@pryntkit/db";
import { Inject } from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { Public, SkipOriginCheck } from "../auth/auth.decorators.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { ApiKeyGuard, CurrentIntegration, IdempotencyService, RequireScopes } from "./api-key.guard.js";
import { attendeeFields } from "./eligibility.js";
import {
  apiError,
  type IntegrationContext,
  launchBody,
  ParticipationService,
  posterBody,
  revisionBody,
  ticketRefBody,
} from "./participation.service.js";
import { ticketBatchBody, ticketPutBody, ticketRevokeBody, TicketsService } from "./tickets.service.js";
import { WebhooksService } from "./webhooks.service.js";

/**
 * Machine-to-machine API for ticketing systems. Authenticated only by API key (Bearer), never by
 * cookies, so the browser session guards are bypassed and ApiKeyGuard runs instead.
 */
@Controller()
@Public()
@SkipOriginCheck()
@UseGuards(ApiKeyGuard)
export class DeveloperApiController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly posters: ParticipationService,
    private readonly tickets: TicketsService,
    private readonly idempotency: IdempotencyService,
    private readonly webhooks: WebhooksService,
  ) {}

  private async integrationFor(ctx: IntegrationContext, id: string) {
    if (id !== ctx.id) throw apiError(404, "INTEGRATION_NOT_FOUND", "Integration not found");
    return this.prisma.developerIntegration.findUniqueOrThrow({ where: { id } });
  }

  // ── Campaigns ─────────────────────────────────────────────────

  @Get("campaigns")
  @RequireScopes("campaigns:read")
  async campaigns(@CurrentIntegration() ctx: IntegrationContext) {
    const rows = await this.prisma.eventCampaign.findMany({
      where: { ownerId: ctx.ownerId, environment: ctx.environment, eligibilityRule: { allowedIntegrationIds: { has: ctx.id } } },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, slug: true, status: true, capacity: true, usedCount: true, startsAt: true, endsAt: true, eligibilityRule: { select: { accessMode: true } } },
    });
    return {
      data: rows.map(({ eligibilityRule, capacity, usedCount, ...c }) => ({ ...c, accessMode: eligibilityRule?.accessMode ?? "PUBLIC", remaining: Math.max(0, capacity - usedCount) })),
    };
  }

  @Get("campaigns/:campaignId")
  @RequireScopes("campaigns:read")
  async campaign(@CurrentIntegration() ctx: IntegrationContext, @Param("campaignId") campaignId: string) {
    const c = await this.posters.campaignForIntegration(ctx, campaignId);
    const { fields, policies } = this.posters.parse(c);
    const block = this.posters.newPosterBlock(c);
    return {
      id: c.id,
      name: c.name,
      status: c.status,
      environment: c.environment,
      accessMode: c.eligibilityRule?.accessMode ?? "PUBLIC",
      startsAt: c.startsAt,
      endsAt: c.endsAt,
      remaining: Math.max(0, c.capacity - c.usedCount),
      acceptingPosters: !block,
      closedReason: block?.code ?? null,
      revisionLimit: c.revisionLimit,
      fields: attendeeFields(fields, policies).map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type,
        required: f.required,
        mode: policies[f.key]?.mode ?? "EDITABLE",
        autofilledFrom: policies[f.key]?.source ?? null,
        maxLength: f.maxLength ?? null,
        options: f.options ?? null,
      })),
    };
  }

  // ── Ticket synchronization (Method B) ─────────────────────────

  @Post("integrations/:id/tickets/batch")
  @HttpCode(200)
  @RequireScopes("tickets:sync")
  async batch(@CurrentIntegration() ctx: IntegrationContext, @Param("id") id: string, @Body(new ZodPipe(ticketBatchBody)) body: z.infer<typeof ticketBatchBody>) {
    const integration = await this.integrationFor(ctx, id);
    const results = [];
    for (const t of body.tickets) results.push(await this.tickets.upsert(integration, t));
    return { data: results };
  }

  @Put("integrations/:id/tickets/:externalTicketId")
  @RequireScopes("tickets:sync")
  async put(
    @CurrentIntegration() ctx: IntegrationContext,
    @Param("id") id: string,
    @Param("externalTicketId") externalTicketId: string,
    @Body(new ZodPipe(ticketPutBody)) body: z.infer<typeof ticketPutBody>,
  ) {
    const integration = await this.integrationFor(ctx, id);
    const parsed = ticketRefBody.shape.externalTicketId.safeParse(externalTicketId);
    if (!parsed.success) throw apiError(400, "INVALID_TICKET_ID", "Invalid ticket ID");
    return this.tickets.upsert(integration, { ...body, externalTicketId: parsed.data });
  }

  @Post("integrations/:id/tickets/:externalTicketId/revoke")
  @HttpCode(200)
  @RequireScopes("tickets:sync")
  async revoke(
    @CurrentIntegration() ctx: IntegrationContext,
    @Param("id") id: string,
    @Param("externalTicketId") externalTicketId: string,
    @Body(new ZodPipe(ticketRevokeBody)) body: z.infer<typeof ticketRevokeBody>,
  ) {
    return this.tickets.revoke(await this.integrationFor(ctx, id), externalTicketId, body);
  }

  // ── Verification & authorization ──────────────────────────────

  @Post("campaigns/:campaignId/tickets/verify")
  @HttpCode(200)
  @RequireScopes("tickets:verify")
  verify(@CurrentIntegration() ctx: IntegrationContext, @Param("campaignId") campaignId: string, @Body(new ZodPipe(ticketRefBody)) body: z.infer<typeof ticketRefBody>) {
    return this.posters.verify(ctx, campaignId, body);
  }

  @Post("campaigns/:campaignId/tickets/authorize")
  @HttpCode(200)
  @RequireScopes("tickets:verify")
  async authorize(
    @CurrentIntegration() ctx: IntegrationContext,
    @Param("campaignId") campaignId: string,
    @Body(new ZodPipe(ticketRefBody)) body: z.infer<typeof ticketRefBody>,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.idempotency.run(ctx.id, key && `authorize:${campaignId}:${key}`, body, async () => ({ status: 200, body: await this.posters.authorizeResponse(ctx, campaignId, body) }));
    if (r.replayed) res.setHeader("Idempotent-Replayed", "true");
    res.status(r.status);
    return r.body;
  }

  // ── Hosted editor launch (Method C / Pattern A) ───────────────

  @Post("campaigns/:campaignId/launch-sessions")
  @RequireScopes("posters:generate")
  async launch(
    @CurrentIntegration() ctx: IntegrationContext,
    @Param("campaignId") campaignId: string,
    @Body(new ZodPipe(launchBody)) body: z.infer<typeof launchBody>,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Replays return the same (single-use) launch URL rather than minting more tokens.
    const r = await this.idempotency.run(ctx.id, key && `launch:${campaignId}:${key}`, body, async () => ({ status: 201, body: await this.posters.createLaunch(ctx, campaignId, body) }));
    if (r.replayed) res.setHeader("Idempotent-Replayed", "true");
    res.status(r.status);
    return r.body;
  }

  // ── Headless rendering (Pattern B) ────────────────────────────

  @Post("campaigns/:campaignId/posters")
  @RequireScopes("posters:generate")
  async createPoster(
    @CurrentIntegration() ctx: IntegrationContext,
    @Param("campaignId") campaignId: string,
    @Body(new ZodPipe(posterBody)) body: z.infer<typeof posterBody>,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.idempotency.run(ctx.id, key && `poster:${campaignId}:${key}`, body, () => this.posters.submitPoster(ctx, campaignId, body));
    if (r.replayed) res.setHeader("Idempotent-Replayed", "true");
    res.status(r.status);
    return r.body;
  }

  @Get("campaigns/:campaignId/posters/:posterId")
  @RequireScopes("posters:read")
  poster(@CurrentIntegration() ctx: IntegrationContext, @Param("campaignId") campaignId: string, @Param("posterId") posterId: string) {
    return this.posters.posterStatus(ctx, campaignId, posterId);
  }

  @Get("campaigns/:campaignId/posters/:posterId/download")
  @RequireScopes("posters:read")
  download(@CurrentIntegration() ctx: IntegrationContext, @Param("campaignId") campaignId: string, @Param("posterId") posterId: string) {
    return this.posters.apiDownload(ctx, campaignId, posterId);
  }

  @Post("campaigns/:campaignId/posters/:posterId/revision")
  @HttpCode(200)
  @RequireScopes("posters:generate")
  async revision(
    @CurrentIntegration() ctx: IntegrationContext,
    @Param("campaignId") campaignId: string,
    @Param("posterId") posterId: string,
    @Body(new ZodPipe(revisionBody)) body: z.infer<typeof revisionBody>,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.idempotency.run(ctx.id, key && `revision:${posterId}:${key}`, body, async () => ({ status: 200, body: await this.posters.apiRevision(ctx, campaignId, posterId, body.values) }));
    if (r.replayed) res.setHeader("Idempotent-Replayed", "true");
    res.status(r.status);
    return r.body;
  }

  // ── Webhook delivery log & replay ─────────────────────────────

  @Get("webhooks/deliveries")
  @RequireScopes("webhooks:manage")
  async deliveries(@CurrentIntegration() ctx: IntegrationContext) {
    return {
      data: await this.prisma.integrationWebhookDelivery.findMany({
        where: { integrationId: ctx.id },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, eventId: true, eventType: true, deliveryStatus: true, attemptCount: true, nextAttemptAt: true, lastStatusCode: true, lastError: true, createdAt: true },
      }),
    };
  }

  @Post("webhooks/deliveries/:id/replay")
  @HttpCode(202)
  @RequireScopes("webhooks:manage")
  async replay(@CurrentIntegration() ctx: IntegrationContext, @Param("id") id: string) {
    const d = z.uuid().safeParse(id).success ? await this.prisma.integrationWebhookDelivery.findFirst({ where: { id, integrationId: ctx.id }, select: { id: true } }) : null;
    if (!d) throw apiError(404, "DELIVERY_NOT_FOUND", "Delivery not found");
    return this.webhooks.replay(null, d.id);
  }
}
