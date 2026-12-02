import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors, UseGuards } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request, Response } from "express";
import { memoryStorage } from "multer";
import { z } from "zod";
import { CurrentUser, OptionalUser, Public, RequirePermissions, SkipOriginCheck } from "../auth/auth.decorators.js";
import { CreatorGuard } from "../auth/creator.guard.js";
import type { AuthenticatedRequest, RequestUser } from "../auth/auth.types.js";
import { ZodPipe } from "../common/zod-validation.pipe.js";
import { ENV, type Env } from "../config/env.js";
import { PaymentsService } from "../payments/payments.service.js";
import { MAX_UPLOAD_BYTES } from "../uploads/uploads.service.js";
import { CAPACITY_PACKAGE_KEYS } from "./capacity-packages.js";
import { createCampaignBody, eligibilityBody, EventCampaignsService, grantBody, groupBody, updateCampaignBody } from "./event-campaigns.service.js";
import {
  adminIntegrationBody,
  adminRevokeKeyBody,
  createIntegrationBody,
  createKeyBody,
  IntegrationsService,
  rotateKeyBody,
  testVerificationBody,
  updateIntegrationBody,
  webhookBody,
} from "./integrations.service.js";
import { OPENAPI } from "./openapi.js";
import { ParticipationService, updateValuesBody } from "./participation.service.js";
import { WebhooksService } from "./webhooks.service.js";

const uuid = new ParseUUIDPipe();
const slugParam = z.string().regex(/^[a-z0-9-]{3,80}$/);

/** Browser token for one participation, scoped to the API and to this campaign. */
const cookieName = (campaignId: string) => `pryntkit_ep_${campaignId.replaceAll("-", "")}`;

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

function sendPng(res: Response, file: { body: Buffer; filename: string }) {
  res
    .status(200)
    .setHeader("Content-Type", "image/png")
    .setHeader("Content-Disposition", `attachment; filename="${file.filename.replace(/[^\w.\-]/g, "_")}"`)
    .setHeader("Content-Length", String(file.body.length))
    .setHeader("Cache-Control", "private, no-store")
    .setHeader("X-Content-Type-Options", "nosniff")
    .send(file.body);
}

/** Hosted poster editor: guests and launched ticket holders. No account needed. */
@Controller()
@Public()
export class EventsPublicController {
  constructor(
    private readonly posters: ParticipationService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private setCookie(res: Response, campaignId: string, token: string) {
    res.cookie(cookieName(campaignId), token, {
      httpOnly: true,
      sameSite: "lax",
      secure: this.env.NODE_ENV === "production",
      path: "/api/v1/events",
      maxAge: 60 * 24 * 60 * 60 * 1000,
    });
  }

  private async token(req: Request, slug: string) {
    const c = await this.posters.campaignBySlug(slugParam.parse(slug));
    return readCookie(req, cookieName(c.id));
  }

  @Get("developer/openapi.json")
  openapi() {
    return OPENAPI;
  }

  @Get("events/:slug")
  campaign(@Param("slug") slug: string) {
    return this.posters.publicCampaign(slugParam.parse(slug));
  }

  @Post("events/:slug/participations")
  async start(@Param("slug") slug: string, @Req() req: Request, @Res({ passthrough: true }) res: Response, @OptionalUser() user: RequestUser | null) {
    const c = await this.posters.campaignBySlug(slugParam.parse(slug));
    const r = await this.posters.startGuest(c.slug, readCookie(req, cookieName(c.id)), user?.id ?? null);
    this.setCookie(res, c.id, r.accessToken);
    res.status(r.created ? 201 : 200);
    return { participationId: r.participationId };
  }

  @Get("events/:slug/me")
  async me(@Param("slug") slug: string, @Req() req: Request) {
    const { c, p } = await this.posters.byAccessToken(slug, await this.token(req, slug));
    return { ...this.posters.participationView(c, p), previewValues: this.posters.previewValues(p) };
  }

  @Patch("events/:slug/me")
  async update(@Param("slug") slug: string, @Req() req: Request, @Body(new ZodPipe(updateValuesBody)) body: z.infer<typeof updateValuesBody>) {
    return this.posters.updateValues(slug, await this.token(req, slug), body);
  }

  @Post("events/:slug/me/uploads")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 } }))
  async upload(@Param("slug") slug: string, @Req() req: Request, @UploadedFile() file?: Express.Multer.File) {
    return this.posters.upload(slug, await this.token(req, slug), file);
  }

  @Get("events/:slug/me/uploads/:id/content")
  async uploadContent(@Param("slug") slug: string, @Param("id") id: string, @Query("size") size: string | undefined, @Req() req: Request, @Res() res: Response) {
    const obj = await this.posters.uploadContent(slug, await this.token(req, slug), id, size === "thumb" ? "thumb" : "full");
    res
      .status(200)
      .setHeader("Content-Type", obj.contentType)
      .setHeader("Cache-Control", "private, max-age=3600")
      .setHeader("X-Content-Type-Options", "nosniff")
      .setHeader("Content-Security-Policy", "default-src 'none'")
      .send(obj.body);
  }

  /** Creates the poster (first time) or applies a revision (later). Waits for the render. */
  @Post("events/:slug/me/finalize")
  @HttpCode(200)
  async finalize(@Param("slug") slug: string, @Req() req: Request) {
    const { c, p } = await this.posters.byAccessToken(slug, await this.token(req, slug));
    if (p.status === "FINALIZED") await this.posters.revise(p.id);
    else await this.posters.finalize(p.id);
    const fresh = await this.posters.byAccessToken(slug, await this.token(req, slug));
    return this.posters.participationView(c, fresh.p);
  }

  @Get("events/:slug/me/poster")
  async poster(@Param("slug") slug: string, @Req() req: Request, @Res() res: Response) {
    sendPng(res, await this.posters.browserDownload(slug, await this.token(req, slug)));
  }

  /** Swaps a single-use launch token for the participation cookie. */
  @Post("launch/exchange")
  @HttpCode(200)
  async exchange(@Body(new ZodPipe(z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }))) body: { token: string }, @Res({ passthrough: true }) res: Response) {
    const r = await this.posters.exchangeLaunch(body.token);
    this.setCookie(res, r.campaignId, r.accessToken);
    return { slug: r.slug, returnUrl: r.returnUrl };
  }

  /** Short-lived signed download link (from the headless API). No cookies or keys involved. */
  @Get("poster-files/:id")
  @SkipOriginCheck()
  async signedFile(@Param("id", uuid) id: string, @Query("r") r: string, @Query("exp") exp: string, @Query("sig") sig: string, @Res() res: Response) {
    sendPng(res, await this.posters.signedFile(id, String(r ?? ""), String(exp ?? ""), String(sig ?? "")));
  }
}

/** Organizer dashboard: campaigns, ticket access and developer integrations (Better Auth session). */
@Controller()
@UseGuards(CreatorGuard)
export class OrganizerController {
  constructor(
    private readonly campaigns: EventCampaignsService,
    private readonly integrations: IntegrationsService,
    private readonly payments: PaymentsService,
    private readonly webhooks: WebhooksService,
  ) {}

  @Get("organizer/templates")
  templates(@CurrentUser() user: RequestUser) {
    return this.campaigns.templates(user.id);
  }

  @Get("organizer/campaigns")
  list(@CurrentUser() user: RequestUser) {
    return this.campaigns.list(user.id);
  }

  @Post("organizer/campaigns")
  create(@CurrentUser() user: RequestUser, @Body(new ZodPipe(createCampaignBody)) body: z.infer<typeof createCampaignBody>, @Req() req: AuthenticatedRequest) {
    return this.campaigns.create(user.id, body, req);
  }

  @Get("organizer/campaigns/:id")
  get(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.campaigns.get(user.id, id);
  }

  @Patch("organizer/campaigns/:id")
  update(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(updateCampaignBody)) body: z.infer<typeof updateCampaignBody>, @Req() req: AuthenticatedRequest) {
    return this.campaigns.update(user.id, id, body, req);
  }

  @Put("organizer/campaigns/:id/eligibility")
  eligibility(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(eligibilityBody)) body: z.infer<typeof eligibilityBody>, @Req() req: AuthenticatedRequest) {
    return this.campaigns.setEligibility(user.id, id, body, req);
  }

  @Put("organizer/campaigns/:id/field-policies")
  policies(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.campaigns.setFieldPolicies(user.id, id, body, req);
  }

  @Get("organizer/campaigns/:id/activity")
  activity(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.campaigns.activity(user.id, id);
  }

  @Get("organizer/campaigns/:id/participants")
  participants(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.campaigns.participants(user.id, id);
  }

  @Post("organizer/campaigns/:id/capacity/checkout")
  checkout(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(z.object({ package: z.enum(CAPACITY_PACKAGE_KEYS) }))) body: { package: (typeof CAPACITY_PACKAGE_KEYS)[number] }) {
    return this.payments.checkoutCampaignCapacity({ id: user.id, email: user.email }, id, body.package);
  }

  @Get("organizer/campaign-groups")
  groups(@CurrentUser() user: RequestUser) {
    return this.campaigns.groups(user.id);
  }

  @Post("organizer/campaign-groups")
  createGroup(@CurrentUser() user: RequestUser, @Body(new ZodPipe(groupBody)) body: z.infer<typeof groupBody>) {
    return this.campaigns.createGroup(user.id, body);
  }

  @Patch("organizer/campaign-groups/:id")
  updateGroup(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(groupBody.partial())) body: Partial<z.infer<typeof groupBody>>) {
    return this.campaigns.updateGroup(user.id, id, body);
  }

  // ── Developer integrations (spec: /developer/integrations) ────

  @Post("developer/integrations")
  createIntegration(@CurrentUser() user: RequestUser, @Body(new ZodPipe(createIntegrationBody)) body: z.infer<typeof createIntegrationBody>, @Req() req: AuthenticatedRequest) {
    return this.integrations.create(user.id, body, req);
  }

  @Get("developer/integrations")
  listIntegrations(@CurrentUser() user: RequestUser) {
    return this.integrations.list(user.id);
  }

  @Get("developer/integrations/:id")
  getIntegration(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.integrations.get(user.id, id);
  }

  @Patch("developer/integrations/:id")
  updateIntegration(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(updateIntegrationBody)) body: z.infer<typeof updateIntegrationBody>, @Req() req: AuthenticatedRequest) {
    return this.integrations.update(user.id, id, body, req);
  }

  @Post("developer/integrations/:id/rotate-key")
  rotateKey(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(rotateKeyBody)) body: z.infer<typeof rotateKeyBody>, @Req() req: AuthenticatedRequest) {
    return this.integrations.rotateKey(user.id, id, body, req);
  }

  @Post("developer/integrations/:id/revoke")
  @HttpCode(200)
  revokeIntegration(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Req() req: AuthenticatedRequest) {
    return this.integrations.revoke(user.id, id, req);
  }

  @Post("developer/integrations/:id/keys")
  createKey(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(createKeyBody)) body: z.infer<typeof createKeyBody>, @Req() req: AuthenticatedRequest) {
    return this.integrations.createKey(user.id, id, body, req);
  }

  @Delete("developer/integrations/:id/keys/:keyId")
  revokeKey(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Param("keyId", uuid) keyId: string, @Req() req: AuthenticatedRequest) {
    return this.integrations.revokeKey(user.id, id, keyId, req);
  }

  @Put("developer/integrations/:id/verification")
  verification(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.integrations.setVerification(user.id, id, body, req);
  }

  @Put("developer/integrations/:id/webhook")
  webhook(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(webhookBody)) body: z.infer<typeof webhookBody>, @Req() req: AuthenticatedRequest) {
    return this.integrations.setWebhook(user.id, id, body, req);
  }

  @Post("developer/integrations/:id/webhook/rotate-secret")
  rotateSecret(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Req() req: AuthenticatedRequest) {
    return this.integrations.rotateWebhookSecret(user.id, id, req);
  }

  @Post("developer/integrations/:id/webhook/test")
  @HttpCode(200)
  testWebhook(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.integrations.testWebhook(user.id, id);
  }

  @Get("developer/integrations/:id/webhook/deliveries")
  deliveries(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.integrations.deliveries(user.id, id);
  }

  @Post("developer/integrations/:id/webhook/deliveries/:deliveryId/replay")
  @HttpCode(202)
  replay(@CurrentUser() user: RequestUser, @Param("deliveryId", uuid) deliveryId: string) {
    return this.webhooks.replay(user.id, deliveryId);
  }

  @Get("developer/integrations/:id/tickets")
  tickets(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Query("q") q?: string) {
    return this.integrations.tickets_(user.id, id, typeof q === "string" ? q.slice(0, 120) : undefined);
  }

  @Post("developer/integrations/:id/sandbox-fixtures")
  @HttpCode(200)
  fixtures(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.integrations.loadFixtures(user.id, id);
  }

  @Get("developer/integrations/:id/verification-logs")
  logs(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string) {
    return this.integrations.logs(user.id, id);
  }

  @Post("developer/integrations/:id/test-verification")
  @HttpCode(200)
  testVerification(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(testVerificationBody)) body: z.infer<typeof testVerificationBody>) {
    return this.integrations.testVerification(user.id, id, body);
  }
}

/** Platform staff. */
@Controller("admin")
export class AdminIntegrationsController {
  constructor(
    private readonly integrations: IntegrationsService,
    private readonly campaigns: EventCampaignsService,
  ) {}

  @Get("integrations")
  @RequirePermissions({ integration: ["read"] })
  list() {
    return this.integrations.adminList();
  }

  @Get("integrations/overview")
  @RequirePermissions({ integration: ["read"] })
  overview() {
    return this.integrations.adminOverview();
  }

  @Get("integrations/verification-logs")
  @RequirePermissions({ integration: ["read"] })
  logs(@Query("outcome") outcome?: string) {
    return this.integrations.adminLogs(outcome);
  }

  @Patch("integrations/:id")
  @RequirePermissions({ integration: ["manage"] })
  update(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(adminIntegrationBody)) body: z.infer<typeof adminIntegrationBody>, @Req() req: AuthenticatedRequest) {
    return this.integrations.adminUpdate(user.id, id, body, req);
  }

  @Post("integration-keys/:id/revoke")
  @HttpCode(200)
  @RequirePermissions({ integration: ["manage"] })
  revokeKey(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(adminRevokeKeyBody)) body: z.infer<typeof adminRevokeKeyBody>, @Req() req: AuthenticatedRequest) {
    return this.integrations.adminRevokeKey(user.id, id, body.reason, req);
  }

  @Get("event-campaigns")
  @RequirePermissions({ integration: ["read"] })
  campaignsList() {
    return this.campaigns.adminList();
  }

  @Post("event-campaigns/:id/capacity-grants")
  @RequirePermissions({ integration: ["manage"] })
  grant(@CurrentUser() user: RequestUser, @Param("id", uuid) id: string, @Body(new ZodPipe(grantBody)) body: z.infer<typeof grantBody>, @Req() req: AuthenticatedRequest) {
    return this.campaigns.grant(user.id, id, body, req);
  }
}
