import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnauthorizedException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  applyFields,
  designDocument,
  type DesignDocument,
  type FieldValues,
  parseImageValue,
  referencedUploads,
  type TemplateField,
  templateFields,
  validateValues,
} from "@pryntkit/design-schema";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { exportPng } from "@pryntkit/exporter";
import { z } from "zod";
import { TemplateAssetsService } from "../admin/assets/template-assets.controller.js";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { buildObjectKey, StorageService } from "../storage/storage.service.js";
import { MAX_UPLOAD_BYTES, processImage } from "../uploads/uploads.service.js";
import { generateToken, safeEqualHex, SecretBox, sha256 } from "./crypto.js";
import {
  attendeeFields,
  effectiveFields,
  evaluateEligibility,
  initialValues,
  mergeValues,
  parsePolicies,
  REASON_MESSAGES,
  type ReasonCode,
  type RuleView,
  type TicketView,
} from "./eligibility.js";
import { ProviderUnavailableError, TicketsService, toTicketView } from "./tickets.service.js";
import { enqueueCapacityEvents, enqueueWebhook } from "./webhooks.service.js";

export const LAUNCH_TTL_SECONDS = 300;
export const DOWNLOAD_TTL_SECONDS = 300;
const MAX_UPLOADS_PER_PARTICIPATION = 10;

/** The caller authenticated by an API key (set by ApiKeyGuard). */
export interface IntegrationContext {
  id: string;
  ownerId: string;
  environment: "LIVE" | "SANDBOX";
  credentialId: string;
  scopes: string[];
}

export const ticketRefBody = z.object({
  /** Optional: must match the key's own integration when given. */
  integrationId: z.uuid().optional(),
  externalEventId: z.string().trim().min(1).max(120),
  externalTicketId: z.string().trim().min(1).max(120),
});
export type TicketRef = z.infer<typeof ticketRefBody>;

export const launchBody = ticketRefBody.extend({ returnUrl: z.url().max(500).optional() });
export const posterBody = ticketRefBody.extend({ values: z.record(z.string(), z.unknown()).default({}) });
export const revisionBody = z.object({ values: z.record(z.string(), z.unknown()).default({}) });
export const updateValuesBody = z.object({ revision: z.number().int().min(1), values: z.record(z.string(), z.unknown()) });

/** Error with a stable machine-readable code (documented in the developer portal). */
export function apiError(status: number, code: string, message: string, extra: Record<string, unknown> = {}): HttpException {
  return new HttpException({ statusCode: status, code, message, ...extra }, status);
}

const denied = (reason: ReasonCode) =>
  apiError(403, "NOT_ELIGIBLE", REASON_MESSAGES[reason], { authorized: false, reasonCode: reason });

const campaignInclude = {
  templateVersion: { select: { document: true, fields: true } },
  template: { select: { title: true, slug: true } },
  eligibilityRule: true,
  group: true,
} satisfies Prisma.EventCampaignInclude;
type CampaignRow = Prisma.EventCampaignGetPayload<{ include: typeof campaignInclude }>;

const participationInclude = {
  ticket: { include: { ticket: true } },
} satisfies Prisma.CampaignParticipationInclude;
type ParticipationRow = Prisma.CampaignParticipationGetPayload<{ include: typeof participationInclude }>;

@Injectable()
export class ParticipationService {
  private readonly log = new Logger("Posters");

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
    private readonly tickets: TicketsService,
    private readonly storage: StorageService,
    private readonly assets: TemplateAssetsService,
    private readonly box: SecretBox,
  ) {}

  // ── Campaign helpers ──────────────────────────────────────────

  async campaign(id: string): Promise<CampaignRow> {
    const c = await this.prisma.eventCampaign.findUnique({ where: { id }, include: campaignInclude });
    if (!c) throw apiError(404, "CAMPAIGN_NOT_FOUND", "Campaign not found");
    return c;
  }

  async campaignBySlug(slug: string): Promise<CampaignRow> {
    const c = await this.prisma.eventCampaign.findUnique({ where: { slug }, include: campaignInclude });
    if (!c || c.status === "DRAFT") throw apiError(404, "CAMPAIGN_NOT_FOUND", "Campaign not found");
    return c;
  }

  parse(c: CampaignRow): { document: DesignDocument; fields: TemplateField[]; policies: ReturnType<typeof parsePolicies> } {
    return {
      document: designDocument.parse(c.templateVersion.document),
      fields: templateFields.parse(c.templateVersion.fields),
      policies: parsePolicies(c.fieldPolicies),
    };
  }

  private rule(c: CampaignRow): RuleView | null {
    return c.eligibilityRule as RuleView | null;
  }

  private ticketMode(c: CampaignRow): boolean {
    return (c.eligibilityRule?.accessMode ?? "PUBLIC") !== "PUBLIC";
  }

  /** Why a new finalization can't happen right now (null = it can). */
  newPosterBlock(c: Pick<CampaignRow, "status" | "startsAt" | "endsAt" | "capacity" | "usedCount">, now = new Date()): { code: string; message: string } | null {
    if (c.endsAt && c.endsAt <= now) return { code: "CAMPAIGN_EXPIRED", message: "This campaign has ended." };
    if (c.status !== "ACTIVE") return { code: "CAMPAIGN_NOT_ACTIVE", message: "This campaign isn't open right now." };
    if (c.startsAt && c.startsAt > now) return { code: "CAMPAIGN_NOT_STARTED", message: "This campaign hasn't started yet." };
    if (c.usedCount >= c.capacity) return { code: "CAPACITY_EXHAUSTED", message: "This campaign has reached its poster limit." };
    return null;
  }

  /**
   * A key may only reach campaigns of its own organizer, in its own environment, that list its
   * integration. Anything else looks exactly like a campaign that doesn't exist.
   */
  async campaignForIntegration(ctx: IntegrationContext, campaignId: string): Promise<CampaignRow> {
    const c = z.uuid().safeParse(campaignId).success ? await this.prisma.eventCampaign.findUnique({ where: { id: campaignId }, include: campaignInclude }) : null;
    const ok = c && c.ownerId === ctx.ownerId && c.environment === ctx.environment && (c.eligibilityRule?.allowedIntegrationIds ?? []).includes(ctx.id);
    if (!ok) throw apiError(404, "CAMPAIGN_NOT_FOUND", "Campaign not found");
    return c;
  }

  private assertRef(ctx: IntegrationContext, ref: TicketRef) {
    if (ref.integrationId && ref.integrationId !== ctx.id) throw apiError(403, "INTEGRATION_MISMATCH", "integrationId doesn't match this API key");
  }

  // ── Ticket checks (API-key callers) ───────────────────────────

  /** Resolves the ticket from a trusted source and evaluates the campaign's rule. Every decision is logged. */
  private async checkTicket(ctx: IntegrationContext, c: CampaignRow, ref: TicketRef, action: string): Promise<{ ticket: TicketView & { id: string } } | { reason: ReasonCode }> {
    const integration = await this.prisma.developerIntegration.findUniqueOrThrow({ where: { id: ctx.id } });
    const base = { integrationId: ctx.id, campaignId: c.id, action, externalEventId: ref.externalEventId, externalTicketId: ref.externalTicketId };
    let ticket: (TicketView & { id: string }) | null;
    try {
      ticket = (await this.tickets.resolve(integration, ref.externalEventId, ref.externalTicketId)).ticket;
    } catch (e) {
      if (e instanceof ProviderUnavailableError) await this.tickets.log({ ...base, outcome: "ERROR", reasonCode: "PROVIDER_UNAVAILABLE" });
      throw e;
    }
    let result = ticket
      ? ticket.externalEventId !== ref.externalEventId
        ? ({ eligible: false, reason: "WRONG_EVENT" } as const)
        : evaluateEligibility(this.rule(c), ticket)
      : ({ eligible: false, reason: "TICKET_NOT_FOUND" } as const);
    // PUBLIC campaigns used through the API still need a real ticket to bind the poster to.
    if (result.eligible && !ticket) result = { eligible: false, reason: "TICKET_NOT_FOUND" };
    await this.tickets.log({ ...base, outcome: result.eligible ? "ALLOWED" : "DENIED", reasonCode: result.eligible ? "OK" : result.reason });
    return result.eligible ? { ticket: ticket! } : { reason: result.reason };
  }

  private async binding(c: CampaignRow, ctx: IntegrationContext, ref: TicketRef) {
    return this.prisma.campaignTicketParticipation.findUnique({
      where: {
        integrationId_externalEventId_externalTicketId_campaignId: {
          integrationId: ctx.id,
          externalEventId: ref.externalEventId,
          externalTicketId: ref.externalTicketId,
          campaignId: c.id,
        },
      },
      include: { participation: true },
    });
  }

  /** Has this ticket already claimed a poster elsewhere in an event-wide (grouped) limit? */
  private async groupBlocked(c: CampaignRow, ticketId: string): Promise<boolean> {
    if (!c.group?.onePosterPerTicket) return false;
    const claim = await this.prisma.ticketGroupEntitlement.findUnique({ where: { groupId_ticketId: { groupId: c.group.id, ticketId } }, select: { campaignId: true } });
    return !!claim && claim.campaignId !== c.id;
  }

  async verify(ctx: IntegrationContext, campaignId: string, ref: TicketRef) {
    this.assertRef(ctx, ref);
    const c = await this.campaignForIntegration(ctx, campaignId);
    const check = await this.checkTicket(ctx, c, ref, "verify");
    const existing = await this.binding(c, ctx, ref);
    const existingPoster = existing?.participation.status === "FINALIZED";
    if ("reason" in check) return { eligible: false, reasonCode: check.reason, message: REASON_MESSAGES[check.reason], existingPoster: false };
    if (!existingPoster && (await this.groupBlocked(c, check.ticket.id))) {
      return { eligible: false, reasonCode: "GROUP_LIMIT_REACHED", message: "This ticket already has a poster for this event.", existingPoster: false };
    }
    const block = existingPoster ? null : this.newPosterBlock(c);
    return {
      eligible: !block,
      ...(block ? { reasonCode: block.code, message: block.message } : {}),
      existingPoster,
      posterId: existing?.participationId ?? null,
      ticket: { categoryId: check.ticket.categoryId, categoryName: check.ticket.categoryName, status: check.ticket.status },
    };
  }

  /**
   * Binds a verified ticket to its participation in this campaign, creating it on first use.
   * The (integration, event, ticket, campaign) unique key means a ticket always gets the same
   * participation, whichever browser, session or API call asks.
   */
  async authorize(ctx: IntegrationContext, campaignId: string, ref: TicketRef, action: "authorize" | "launch" | "poster" = "authorize") {
    this.assertRef(ctx, ref);
    const c = await this.campaignForIntegration(ctx, campaignId);
    const check = await this.checkTicket(ctx, c, ref, action);
    if ("reason" in check) throw denied(check.reason);
    const { ticket } = check;
    const { fields, policies } = this.parse(c);

    let existing = await this.binding(c, ctx, ref);
    if (existing?.participation.status === "FINALIZED") {
      return { participationId: existing.participationId, existingPoster: true, campaign: c, ticket };
    }
    const block = this.newPosterBlock(c);
    if (block) throw apiError(409, block.code, block.message, { authorized: false });
    if (await this.groupBlocked(c, ticket.id)) throw apiError(409, "GROUP_LIMIT_REACHED", "This ticket already has a poster for this event.", { authorized: false });

    if (!existing) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const p = await tx.campaignParticipation.create({
            data: { campaignId: c.id, source: action === "launch" ? "LAUNCH" : "HEADLESS", values: initialValues(fields, policies, ticket) },
          });
          await tx.campaignTicketParticipation.create({
            data: {
              campaignId: c.id,
              integrationId: ctx.id,
              externalEventId: ref.externalEventId,
              externalTicketId: ref.externalTicketId,
              ticketId: ticket.id,
              participationId: p.id,
              eligibilityVerifiedAt: new Date(),
            },
          });
        });
      } catch (e) {
        // Concurrent first requests for the same ticket: the loser uses the winner's participation.
        if ((e as { code?: string }).code !== "P2002") throw e;
      }
      existing = await this.binding(c, ctx, ref);
      if (!existing) throw new ConflictException("Please retry");
    } else {
      // Ticket data may have changed since (e.g. a corrected name): refresh locked fields.
      const { values } = mergeValues(fields, policies, existing.participation.values as FieldValues, {}, ticket);
      await this.prisma.$transaction([
        this.prisma.campaignParticipation.update({ where: { id: existing.participationId }, data: { values: values as Prisma.InputJsonValue } }),
        this.prisma.campaignTicketParticipation.update({ where: { id: existing.id }, data: { eligibilityVerifiedAt: new Date() } }),
      ]);
    }
    return { participationId: existing.participationId, existingPoster: false, campaign: c, ticket };
  }

  async authorizeResponse(ctx: IntegrationContext, campaignId: string, ref: TicketRef) {
    const a = await this.authorize(ctx, campaignId, ref, "authorize");
    const p = await this.prisma.campaignParticipation.findUniqueOrThrow({ where: { id: a.participationId } });
    const { fields, policies } = this.parse(a.campaign);
    const visible = attendeeFields(fields, policies).map((f) => f.key);
    return {
      authorized: true,
      posterId: a.participationId,
      existingPoster: a.existingPoster,
      // Only values of fields the attendee can see; hidden fields stay server-side.
      autofill: Object.fromEntries(Object.entries(p.values as FieldValues).filter(([k]) => visible.includes(k) && policies[k]?.source)),
    };
  }

  // ── Hosted editor launch (Method C) ───────────────────────────

  async createLaunch(ctx: IntegrationContext, campaignId: string, body: z.infer<typeof launchBody>) {
    const a = await this.authorize(ctx, campaignId, body, "launch");
    const { token, hash } = generateToken();
    await this.prisma.posterLaunchSession.create({
      data: {
        campaignId: a.campaign.id,
        participationId: a.participationId,
        integrationId: ctx.id,
        tokenHash: hash,
        returnUrl: body.returnUrl ?? null,
        expiresAt: new Date(Date.now() + LAUNCH_TTL_SECONDS * 1000),
      },
    });
    return {
      authorized: true,
      launchUrl: `${this.env.APP_URL.replace(/\/$/, "")}/launch/${token}`,
      expiresIn: LAUNCH_TTL_SECONDS,
      existingPoster: a.existingPoster,
      posterId: a.participationId,
    };
  }

  /**
   * Consumes a launch token (once, before it expires) and issues a fresh browser token for the
   * participation. Earlier browser tokens for the same participation stop working.
   */
  async exchangeLaunch(token: string) {
    const hash = sha256(token);
    const now = new Date();
    const { count } = await this.prisma.posterLaunchSession.updateMany({ where: { tokenHash: hash, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
    if (count !== 1) throw apiError(410, "LAUNCH_LINK_INVALID", "This poster link has expired or was already used. Go back to your ticket page and open it again.");
    const s = await this.prisma.posterLaunchSession.findUniqueOrThrow({ where: { tokenHash: hash }, include: { campaign: { select: { id: true, slug: true } } } });
    const access = generateToken();
    await this.prisma.campaignParticipation.update({ where: { id: s.participationId }, data: { accessTokenHash: access.hash } });
    return { campaignId: s.campaign.id, slug: s.campaign.slug, accessToken: access.token, returnUrl: s.returnUrl };
  }

  // ── Browser participation (hosted editor) ─────────────────────

  async publicCampaign(slug: string) {
    const c = await this.campaignBySlug(slug);
    const { document, fields, policies } = this.parse(c);
    const block = this.newPosterBlock(c);
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      accessMode: c.eligibilityRule?.accessMode ?? "PUBLIC",
      sandbox: c.environment === "SANDBOX",
      open: !block,
      closedReason: block?.code ?? null,
      template: { title: c.template.title },
      document,
      fields: attendeeFields(fields, policies),
      /** Every field's layout (targets/defaults) so the preview can draw hidden, ticket-filled fields. */
      previewFields: fields,
    };
  }

  /** PUBLIC campaigns only: anyone with the link gets (or resumes) a guest participation. */
  async startGuest(slug: string, existingToken: string | undefined, userId: string | null) {
    const c = await this.campaignBySlug(slug);
    if (this.ticketMode(c)) throw apiError(403, "TICKET_REQUIRED", "This poster is only for verified ticket holders. Open it from your ticket page.");
    if (existingToken) {
      const p = await this.prisma.campaignParticipation.findFirst({ where: { accessTokenHash: sha256(existingToken), campaignId: c.id }, select: { id: true } });
      if (p) return { participationId: p.id, accessToken: existingToken, created: false };
    }
    const block = this.newPosterBlock(c);
    if (block) throw apiError(409, block.code, block.message);
    const { fields, policies } = this.parse(c);
    const access = generateToken();
    const p = await this.prisma.campaignParticipation.create({
      data: { campaignId: c.id, source: "GUEST", values: initialValues(fields, policies, null), accessTokenHash: access.hash, userId },
      select: { id: true },
    });
    return { participationId: p.id, accessToken: access.token, created: true };
  }

  /** The participation a browser token belongs to, within this campaign. */
  async byAccessToken(slug: string, token: string | undefined): Promise<{ c: CampaignRow; p: ParticipationRow }> {
    const c = await this.campaignBySlug(slug);
    const p = token ? await this.prisma.campaignParticipation.findFirst({ where: { accessTokenHash: sha256(token), campaignId: c.id }, include: participationInclude }) : null;
    if (!p) throw new UnauthorizedException({ code: "NO_PARTICIPATION", message: "Open this poster from your link to continue." });
    return { c, p };
  }

  private ticketOf(p: ParticipationRow): (TicketView & { id: string }) | null {
    return p.ticket ? toTicketView(p.ticket.ticket) : null;
  }

  revisionsLeft(c: Pick<CampaignRow, "revisionLimit">, p: { status: string; renderCount: number }): number {
    return p.status === "FINALIZED" ? Math.max(0, c.revisionLimit - (p.renderCount - 1)) : c.revisionLimit;
  }

  participationView(c: CampaignRow, p: ParticipationRow) {
    const { fields, policies } = this.parse(c);
    const visible = new Set(attendeeFields(fields, policies).map((f) => f.key));
    const values = Object.fromEntries(Object.entries(p.values as FieldValues).filter(([k]) => visible.has(k)));
    return {
      id: p.id,
      status: p.status,
      revision: p.revision,
      values,
      renderCount: p.renderCount,
      revisionsLeft: this.revisionsLeft(c, p),
      finalizedAt: p.finalizedAt,
      error: p.status === "FAILED" ? (p.renderError ?? "RENDER_FAILED") : null,
      ticket: p.ticket ? { categoryName: p.ticket.ticket.categoryName } : null,
    };
  }

  /**
   * Values for the live preview, including hidden fields (they are printed on the poster, just
   * not editable). Hidden fields only ever hold ticket data mapped by the organizer or defaults.
   */
  previewValues(p: ParticipationRow): FieldValues {
    return p.values as FieldValues;
  }

  private async normalizeImages(participationId: string, fields: TemplateField[], values: FieldValues): Promise<FieldValues> {
    const ids = referencedUploads(fields, values);
    if (ids.length === 0) return values;
    const owned = new Map((await this.prisma.participationUpload.findMany({ where: { participationId, id: { in: ids } } })).map((u) => [u.id, u]));
    const out = { ...values };
    const errors: Record<string, string> = {};
    for (const field of fields.filter((f) => f.type === "image")) {
      const img = parseImageValue(out[field.key] ?? "");
      if (!img) continue;
      const u = owned.get(img.upload);
      if (!u) errors[field.key] = "Upload your photo again";
      else out[field.key] = JSON.stringify({ ...img, aspect: Math.round((u.width / u.height) * 10000) / 10000 });
    }
    if (Object.keys(errors).length) throw new UnprocessableEntityException({ message: "Some fields need attention", fieldErrors: errors });
    return out;
  }

  /** Validates attendee input against the campaign's field policies and stores it. */
  private async applyValues(c: CampaignRow, p: ParticipationRow, incoming: Record<string, unknown>, expectedRevision?: number) {
    if (p.status === "RENDERING" || p.renderStartedAt) throw apiError(409, "RENDER_IN_PROGRESS", "Your poster is being created. Try again in a moment.");
    if (p.status === "FINALIZED" && this.revisionsLeft(c, p) <= 0) throw apiError(409, "REVISION_LIMIT_REACHED", "This poster can't be changed any more.");
    const { fields, policies } = this.parse(c);
    const visible = new Set(attendeeFields(fields, policies).map((f) => f.key));
    const unknown = Object.keys(incoming).filter((k) => !fields.some((f) => f.key === k));
    if (unknown.length) throw new UnprocessableEntityException({ code: "UNKNOWN_FIELDS", message: "Unknown fields", fieldErrors: Object.fromEntries(unknown.map((k) => [k, "Not a field of this template"])) });
    const hiddenSent = Object.keys(incoming).filter((k) => !visible.has(k));
    const { values: merged, lockedErrors } = mergeValues(fields, policies, p.values as FieldValues, incoming, this.ticketOf(p));
    for (const k of hiddenSent) lockedErrors[k] ??= "This field is set by the organizer and can't be changed";
    if (Object.keys(lockedErrors).length) throw new UnprocessableEntityException({ code: "LOCKED_FIELD", message: "Some fields can't be changed", fieldErrors: lockedErrors });
    const result = validateValues(fields, merged);
    if (Object.keys(result.errors).length) throw new UnprocessableEntityException({ code: "INVALID_VALUES", message: "Some fields need attention", fieldErrors: result.errors });
    const values = await this.normalizeImages(p.id, fields, result.values);
    const { count } = await this.prisma.campaignParticipation.updateMany({
      where: { id: p.id, ...(expectedRevision ? { revision: expectedRevision } : {}), renderStartedAt: null, status: { not: "RENDERING" } },
      data: { values: values as Prisma.InputJsonValue, revision: { increment: 1 } },
    });
    if (count !== 1) throw apiError(409, "REVISION_CONFLICT", "This poster was changed in another window. Reload to continue.");
    return this.prisma.campaignParticipation.findUniqueOrThrow({ where: { id: p.id }, include: participationInclude });
  }

  async updateValues(slug: string, token: string | undefined, body: z.infer<typeof updateValuesBody>) {
    const { c, p } = await this.byAccessToken(slug, token);
    const saved = await this.applyValues(c, p, body.values, body.revision);
    return this.participationView(c, saved);
  }

  async upload(slug: string, token: string | undefined, file: { buffer: Buffer; size: number } | undefined) {
    const { p } = await this.byAccessToken(slug, token);
    if (!file) throw new BadRequestException("Choose an image to upload");
    if (file.size > MAX_UPLOAD_BYTES) throw new PayloadTooLargeException("Images must be 10 MB or smaller");
    if ((await this.prisma.participationUpload.count({ where: { participationId: p.id } })) >= MAX_UPLOADS_PER_PARTICIPATION) {
      throw apiError(409, "UPLOAD_LIMIT", "You've uploaded the maximum number of photos for this poster.");
    }
    const img = await processImage(file.buffer);
    const key = buildObjectKey(`event-uploads/${p.campaignId}/${p.id}`, img.keepAlpha ? "png" : "jpg");
    const thumbKey = key.replace(/\.(png|jpg)$/, "-thumb.jpg");
    await this.storage.putObject("private", key, img.data, img.mimeType);
    await this.storage.putObject("private", thumbKey, img.thumb, "image/jpeg");
    const row = await this.prisma.participationUpload.create({
      data: { participationId: p.id, key, thumbKey, mimeType: img.mimeType, width: img.info.width, height: img.info.height, bytes: img.data.length },
      select: { id: true, width: true, height: true },
    });
    return row;
  }

  async uploadContent(slug: string, token: string | undefined, uploadId: string, size: "full" | "thumb") {
    const { p } = await this.byAccessToken(slug, token);
    const u = z.uuid().safeParse(uploadId).success ? await this.prisma.participationUpload.findFirst({ where: { id: uploadId, participationId: p.id } }) : null;
    if (!u) throw new NotFoundException("Image not found");
    const obj = await this.storage.getObject("private", size === "thumb" ? u.thumbKey : u.key);
    if (!obj) throw new NotFoundException("Image not found");
    return obj;
  }

  // ── Rendering & finalization ──────────────────────────────────

  private async render(c: CampaignRow, p: ParticipationRow): Promise<Buffer> {
    const { document, fields } = this.parse(c);
    const doc = applyFields(document, fields, p.values as FieldValues);
    if (c.environment === "SANDBOX") {
      const page = doc.pages[0]!;
      const w = doc.canvas.width;
      const h = doc.canvas.height;
      page.elements.push({
        id: "__sandbox_watermark",
        type: "text",
        x: -w * 0.1,
        y: h / 2 - h * 0.06,
        width: w * 1.2,
        height: h * 0.12,
        text: "SANDBOX · NOT FOR USE",
        fontFamily: "sans",
        fontSize: Math.round(Math.min(w, h) * 0.08),
        fontWeight: 800,
        italic: false,
        color: "#dc2626",
        align: "center",
        lineHeight: 1.1,
        letterSpacing: 0,
        uppercase: false,
        opacity: 0.55,
        rotation: -30,
      } as DesignDocument["pages"][number]["elements"][number]);
    }
    const assetMap = await this.assets.embedMap([doc], "full");
    const uploads = await this.prisma.participationUpload.findMany({ where: { participationId: p.id } });
    const uris = new Map<string, string>();
    for (const u of uploads) {
      const obj = await this.storage.getObject("private", u.key);
      if (obj) uris.set(`upload:${u.id}`, `data:${u.mimeType};base64,${obj.body.toString("base64")}`);
    }
    const imageResolver = TemplateAssetsService.resolverWith(assetMap, (src) => uris.get(src) ?? (src.startsWith("upload:") ? null : src));
    const print = doc.physical.unit === "mm";
    return exportPng(doc, { page: 0, ...(print ? { dpi: 150 } : { scale: 1 }), imageResolver }).data;
  }

  /** Everything a new finalization needs re-checked on the server, right before rendering. */
  private async preflight(c: CampaignRow, p: ParticipationRow, action: "finalize" | "revision") {
    const { fields, policies } = this.parse(c);
    if (action === "finalize") {
      const block = this.newPosterBlock(c);
      if (block) throw apiError(409, block.code, block.message);
    } else if (c.endsAt && c.endsAt <= new Date()) {
      throw apiError(409, "CAMPAIGN_EXPIRED", "This campaign has ended.");
    }
    if (this.ticketMode(c) && !p.ticket) throw apiError(403, "TICKET_REQUIRED", REASON_MESSAGES.TICKET_REQUIRED);
    if (p.ticket) {
      const b = p.ticket;
      const integration = await this.prisma.developerIntegration.findUniqueOrThrow({ where: { id: b.integrationId } });
      const base = { integrationId: b.integrationId, campaignId: c.id, action, externalEventId: b.externalEventId, externalTicketId: b.externalTicketId };
      if (integration.status !== "ACTIVE") {
        await this.tickets.log({ ...base, outcome: "DENIED", reasonCode: "INTEGRATION_SUSPENDED" });
        throw apiError(403, "INTEGRATION_SUSPENDED", "Ticket checks for this event are paused. Please contact the organizer.");
      }
      // Eligibility is evaluated again for every finalization: revoked or changed tickets stop here.
      let ticket: (TicketView & { id: string }) | null;
      try {
        ticket = (await this.tickets.resolve(integration, b.externalEventId, b.externalTicketId)).ticket;
      } catch (e) {
        if (e instanceof ProviderUnavailableError) await this.tickets.log({ ...base, outcome: "ERROR", reasonCode: "PROVIDER_UNAVAILABLE" });
        throw e;
      }
      const result = ticket ? evaluateEligibility(this.rule(c), ticket) : ({ eligible: false, reason: "TICKET_NOT_FOUND" } as const);
      await this.tickets.log({ ...base, outcome: result.eligible ? "ALLOWED" : "DENIED", reasonCode: result.eligible ? "OK" : result.reason });
      if (!result.eligible) throw denied(result.reason);
      if (action === "finalize" && (await this.groupBlocked(c, ticket!.id))) throw apiError(409, "GROUP_LIMIT_REACHED", "This ticket already has a poster for this event.");
    }
    const { errors } = validateValues(effectiveFields(fields, policies), p.values as Record<string, unknown>);
    if (Object.keys(errors).length) throw new UnprocessableEntityException({ code: "INVALID_VALUES", message: "Fill in the required fields first", fieldErrors: errors });
  }

  /**
   * Creates the poster. Capacity is consumed only when the render succeeded, inside one
   * transaction that also writes the ledger entry, so:
   *  - a failed render consumes nothing and can be retried;
   *  - the participation can only ever be charged once (unique ledger entry);
   *  - concurrent finalizations can't overspend (conditional capacity update);
   *  - an event-wide group limit is a unique claim per ticket.
   * Already-finalized participations return the existing poster without re-rendering.
   */
  async finalize(participationId: string): Promise<{ status: "finalized"; existing: boolean }> {
    let p = await this.prisma.campaignParticipation.findUniqueOrThrow({ where: { id: participationId }, include: participationInclude });
    if (p.status === "FINALIZED") return { status: "finalized", existing: true };
    const c = await this.campaign(p.campaignId);
    await this.preflight(c, p, "finalize");

    // Claim the render: only one request moves a participation into RENDERING.
    const now = new Date();
    const claimed = await this.prisma.campaignParticipation.updateMany({
      where: { id: p.id, status: { in: ["DRAFT", "FAILED"] } },
      data: { status: "RENDERING", renderStartedAt: now, renderError: null },
    });
    if (claimed.count !== 1) {
      const current = await this.prisma.campaignParticipation.findUniqueOrThrow({ where: { id: p.id }, select: { status: true } });
      if (current.status === "FINALIZED") return { status: "finalized", existing: true };
      throw apiError(409, "RENDER_IN_PROGRESS", "This poster is already being created.");
    }
    p = await this.prisma.campaignParticipation.findUniqueOrThrow({ where: { id: participationId }, include: participationInclude });

    let png: Buffer;
    try {
      png = await this.render(c, p);
    } catch (e) {
      this.log.error(`Render failed for participation ${p.id}: ${(e as Error).message}`);
      await this.prisma.$transaction(async (tx) => {
        await tx.campaignParticipation.update({ where: { id: p.id }, data: { status: "FAILED", renderError: "RENDER_FAILED", renderStartedAt: null } });
        await enqueueWebhook(tx, {
          campaignId: c.id,
          type: "poster.render_failed",
          dedupeKey: `render_failed:${p.id}:${now.getTime()}`,
          integrationId: p.ticket?.integrationId,
          data: this.posterEventData(p),
        });
      });
      throw apiError(500, "RENDER_FAILED", "We couldn't create your poster. Please try again — no poster was used up.");
    }

    const key = `event-posters/${c.id}/${p.id}/r1.png`;
    await this.storage.putObject("private", key, png, "image/png");
    try {
      await this.prisma.$transaction(async (tx) => {
        const consumed = await tx.$executeRaw`
          UPDATE "event_campaigns" SET "usedCount" = "usedCount" + 1, "updatedAt" = now()
          WHERE "id" = ${c.id}::uuid AND "usedCount" < "capacity" AND "status" = 'ACTIVE'
            AND ("endsAt" IS NULL OR "endsAt" > now()) AND ("startsAt" IS NULL OR "startsAt" <= now())`;
        if (consumed !== 1) {
          const fresh = await tx.eventCampaign.findUniqueOrThrow({ where: { id: c.id } });
          const block = this.newPosterBlock(fresh) ?? { code: "CAPACITY_EXHAUSTED", message: "This campaign has reached its poster limit." };
          throw apiError(409, block.code, block.message);
        }
        await tx.campaignUsageEntry.create({ data: { campaignId: c.id, kind: "FINALIZATION", units: -1, participationId: p.id } });
        if (c.group?.onePosterPerTicket && p.ticket) {
          await tx.ticketGroupEntitlement.create({ data: { groupId: c.group.id, ticketId: p.ticket.ticketId, campaignId: c.id, participationId: p.id } });
        }
        const done = await tx.campaignParticipation.update({
          where: { id: p.id },
          data: { status: "FINALIZED", finalizedAt: new Date(), renderCount: 1, outputKey: key, renderStartedAt: null, renderError: null },
          include: participationInclude,
        });
        await enqueueWebhook(tx, {
          campaignId: c.id,
          type: "poster.finalized",
          dedupeKey: `finalized:${p.id}:1`,
          integrationId: p.ticket?.integrationId,
          data: this.posterEventData(done),
        });
        await enqueueCapacityEvents(tx, await tx.eventCampaign.findUniqueOrThrow({ where: { id: c.id } }));
      });
    } catch (e) {
      // A unique-key clash means another request already charged this participation, or the
      // ticket already claimed its one poster in the event group.
      let err = e;
      if ((e as { code?: string }).code === "P2002") {
        const charged = await this.prisma.campaignUsageEntry.findFirst({ where: { participationId: p.id, kind: "FINALIZATION" }, select: { id: true } });
        err = charged
          ? apiError(409, "ALREADY_FINALIZED", "This poster was already created.")
          : apiError(409, "GROUP_LIMIT_REACHED", "This ticket already has a poster for this event.");
      }
      await this.prisma.campaignParticipation.updateMany({ where: { id: p.id, status: "RENDERING" }, data: { status: "DRAFT", renderStartedAt: null } });
      await this.storage.deleteObject("private", key).catch(() => undefined);
      throw err;
    }
    return { status: "finalized", existing: false };
  }

  /** Re-renders a finalized poster with new values. Never consumes capacity. */
  async revise(participationId: string, values?: Record<string, unknown>) {
    let p = await this.prisma.campaignParticipation.findUniqueOrThrow({ where: { id: participationId }, include: participationInclude });
    if (p.status !== "FINALIZED") throw apiError(409, "NOT_FINALIZED", "Create the poster first.");
    const c = await this.campaign(p.campaignId);
    if (this.revisionsLeft(c, p) <= 0) throw apiError(409, "REVISION_LIMIT_REACHED", "This poster can't be changed any more.");
    if (values && Object.keys(values).length) p = await this.applyValues(c, p, values);
    await this.preflight(c, p, "revision");
    const n = p.renderCount;
    const claimed = await this.prisma.campaignParticipation.updateMany({
      where: { id: p.id, status: "FINALIZED", renderCount: n, renderStartedAt: null },
      data: { renderStartedAt: new Date() },
    });
    if (claimed.count !== 1) throw apiError(409, "RENDER_IN_PROGRESS", "This poster is already being updated.");
    try {
      const png = await this.render(c, p);
      const key = `event-posters/${c.id}/${p.id}/r${n + 1}.png`;
      await this.storage.putObject("private", key, png, "image/png");
      await this.prisma.$transaction(async (tx) => {
        const done = await tx.campaignParticipation.update({ where: { id: p.id }, data: { renderCount: n + 1, outputKey: key, renderStartedAt: null }, include: participationInclude });
        await enqueueWebhook(tx, { campaignId: c.id, type: "poster.finalized", dedupeKey: `finalized:${p.id}:${n + 1}`, integrationId: p.ticket?.integrationId, data: this.posterEventData(done) });
      });
    } catch (e) {
      await this.prisma.campaignParticipation.update({ where: { id: p.id }, data: { renderStartedAt: null } });
      if (e instanceof HttpException) throw e;
      this.log.error(`Revision render failed for ${p.id}: ${(e as Error).message}`);
      throw apiError(500, "RENDER_FAILED", "We couldn't update your poster. Your previous version is unchanged.");
    }
    return { status: "finalized" as const, revision: n + 1 };
  }

  private posterEventData(p: ParticipationRow) {
    return {
      posterId: p.id,
      status: p.status.toLowerCase(),
      renderCount: p.renderCount,
      finalizedAt: p.finalizedAt?.toISOString() ?? null,
      ...(p.ticket ? { externalEventId: p.ticket.externalEventId, externalTicketId: p.ticket.externalTicketId } : {}),
    };
  }

  // ── Headless API (Pattern B) ──────────────────────────────────

  /**
   * Submits a poster job. Responds before rendering finishes (202); a submission is not a
   * finalization. Repeat calls for the same ticket return the same poster id.
   */
  async submitPoster(ctx: IntegrationContext, campaignId: string, body: z.infer<typeof posterBody>) {
    const a = await this.authorize(ctx, campaignId, body, "poster");
    if (a.existingPoster) return { status: 200, body: await this.posterStatus(ctx, campaignId, a.participationId, { existingPoster: true }) };
    let p = await this.prisma.campaignParticipation.findUniqueOrThrow({ where: { id: a.participationId }, include: participationInclude });
    if (p.status === "RENDERING") return { status: 202, body: await this.posterStatus(ctx, campaignId, p.id) };
    if (Object.keys(body.values).length) p = await this.applyValues(a.campaign, p, body.values);
    // Fail fast on anything we can check before queuing (also re-checked at finalization).
    const block = this.newPosterBlock(a.campaign);
    if (block) throw apiError(409, block.code, block.message);
    this.runInBackground(p.id);
    return { status: 202, body: await this.posterStatus(ctx, campaignId, p.id) };
  }

  /** Background job. Outcomes are recorded on the participation (status / renderError). */
  runInBackground(participationId: string) {
    setImmediate(() => {
      this.finalize(participationId).catch(async (e: unknown) => {
        const code = e instanceof HttpException ? ((e.getResponse() as { code?: string }).code ?? "FAILED") : "RENDER_FAILED";
        await this.prisma.campaignParticipation
          .updateMany({ where: { id: participationId, status: { in: ["DRAFT", "RENDERING", "FAILED"] } }, data: { status: "FAILED", renderError: code, renderStartedAt: null } })
          .catch(() => undefined);
      });
    });
  }

  private async ownedPoster(ctx: IntegrationContext, campaignId: string, posterId: string) {
    const c = await this.campaignForIntegration(ctx, campaignId);
    const p = z.uuid().safeParse(posterId).success
      ? await this.prisma.campaignParticipation.findFirst({ where: { id: posterId, campaignId: c.id, ticket: { integrationId: ctx.id } }, include: participationInclude })
      : null;
    if (!p) throw apiError(404, "POSTER_NOT_FOUND", "Poster not found");
    return { c, p };
  }

  async posterStatus(ctx: IntegrationContext, campaignId: string, posterId: string, extra: Record<string, unknown> = {}) {
    const { c, p } = await this.ownedPoster(ctx, campaignId, posterId);
    return {
      posterId: p.id,
      campaignId: c.id,
      status: p.status === "DRAFT" ? "pending" : p.status.toLowerCase(),
      finalized: p.status === "FINALIZED",
      finalizedAt: p.finalizedAt,
      renderCount: p.renderCount,
      revisionsLeft: this.revisionsLeft(c, p),
      error: p.status === "FAILED" ? { code: p.renderError ?? "RENDER_FAILED" } : null,
      ...extra,
    };
  }

  async apiRevision(ctx: IntegrationContext, campaignId: string, posterId: string, values: Record<string, unknown>) {
    const { p } = await this.ownedPoster(ctx, campaignId, posterId);
    await this.revise(p.id, values);
    return this.posterStatus(ctx, campaignId, posterId);
  }

  // ── Downloads ─────────────────────────────────────────────────

  private async assertDownloadAllowed(c: Pick<CampaignRow, "revokedPosterPolicy">, p: ParticipationRow) {
    if (p.status !== "FINALIZED" || !p.outputKey) throw apiError(409, "NOT_FINALIZED", "This poster hasn't been created yet.");
    if (c.revokedPosterPolicy === "BLOCK_DOWNLOADS" && p.ticket) {
      const status = p.ticket.ticket.status;
      if (status === "REVOKED" || status === "CANCELLED" || status === "REFUNDED") {
        throw apiError(403, "TICKET_REVOKED", "Downloads are disabled for this ticket.");
      }
    }
  }

  /** Short-lived signed link; downloading never consumes capacity. */
  signedLink(p: { id: string; renderCount: number }): { url: string; expiresIn: number } {
    const exp = Math.floor(Date.now() / 1000) + DOWNLOAD_TTL_SECONDS;
    const sig = this.box.sign(`${p.id}.${p.renderCount}.${exp}`);
    return { url: `${this.env.APP_URL.replace(/\/$/, "")}/api/v1/poster-files/${p.id}?r=${p.renderCount}&exp=${exp}&sig=${sig}`, expiresIn: DOWNLOAD_TTL_SECONDS };
  }

  async apiDownload(ctx: IntegrationContext, campaignId: string, posterId: string) {
    const { c, p } = await this.ownedPoster(ctx, campaignId, posterId);
    await this.assertDownloadAllowed(c, p);
    return this.signedLink(p);
  }

  async browserDownload(slug: string, token: string | undefined) {
    const { c, p } = await this.byAccessToken(slug, token);
    await this.assertDownloadAllowed(c, p);
    return this.file(c, p);
  }

  private async file(c: CampaignRow | { slug: string }, p: ParticipationRow) {
    const obj = await this.storage.getObject("private", p.outputKey!);
    if (!obj) throw new GoneException("The poster file is missing. Please contact support.");
    return { body: obj.body, filename: `${c.slug}-poster.png` };
  }

  async signedFile(posterId: string, r: string, exp: string, sig: string) {
    const expires = Number(exp);
    if (!/^[0-9a-f]{64}$/.test(sig) || !Number.isInteger(expires) || expires < Date.now() / 1000) throw apiError(410, "LINK_EXPIRED", "This download link has expired.");
    const expected = this.box.sign(`${posterId}.${r}.${expires}`);
    if (!safeEqualHex(expected, sig)) throw apiError(403, "INVALID_SIGNATURE", "Invalid download link.");
    const p = await this.prisma.campaignParticipation.findUnique({ where: { id: posterId }, include: participationInclude });
    if (!p || String(p.renderCount) !== r) throw apiError(410, "LINK_EXPIRED", "This download link is out of date.");
    const c = await this.campaign(p.campaignId);
    await this.assertDownloadAllowed(c, p);
    return this.file(c, p);
  }
}

