import { randomBytes } from "node:crypto";
import { BadRequestException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { templateFields } from "@pryntkit/design-schema";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { z } from "zod";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedRequest } from "../auth/auth.types.js";
import { published } from "../catalog/catalog.service.js";
import { slugify } from "../catalog/slugs.js";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { CAPACITY_PACKAGES, SANDBOX_CAPACITY } from "./capacity-packages.js";
import { ACCESS_MODES, fieldPolicies, PERMITTABLE_STATUSES, parsePolicies, ruleConfiguration, TICKET_SOURCES } from "./eligibility.js";
import { enqueueCapacityEvents, enqueueWebhook } from "./webhooks.service.js";

const extId = z.string().trim().min(1).max(120);

export const createCampaignBody = z.object({
  name: z.string().trim().min(3).max(80),
  templateId: z.uuid(),
  description: z.string().trim().max(500).optional(),
  environment: z.enum(["LIVE", "SANDBOX"]).default("LIVE"),
});

export const updateCampaignBody = z
  .object({
    name: z.string().trim().min(3).max(80),
    description: z.string().trim().max(500).nullable(),
    status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "ENDED"]),
    startsAt: z.iso.datetime({ offset: true }).nullable(),
    endsAt: z.iso.datetime({ offset: true }).nullable(),
    lowCapacityThreshold: z.number().int().min(0).max(100_000),
    revisionLimit: z.number().int().min(0).max(10),
    revokedPosterPolicy: z.enum(["KEEP_AVAILABLE", "BLOCK_DOWNLOADS"]),
    groupId: z.uuid().nullable(),
  })
  .partial();

export const eligibilityBody = z.object({
  accessMode: z.enum(ACCESS_MODES),
  allowedIntegrationIds: z.array(z.uuid()).max(20).default([]),
  allowedEventIds: z.array(extId).max(50).default([]),
  allowedCategoryIds: z.array(extId).max(100).default([]),
  allowedCategoryNames: z.array(z.string().trim().min(1).max(120)).max(100).default([]),
  permittedStatuses: z.array(z.enum(PERMITTABLE_STATUSES)).min(1).default(["VALID", "CHECKED_IN"]),
  allowedTicketKeys: z.array(z.string().trim().regex(/^[^:\s]{1,120}:[^:\s]{1,120}$/, 'Use "eventId:ticketId"')).max(5000).default([]),
  configuration: ruleConfiguration.default({}),
});

export const groupBody = z.object({ name: z.string().trim().min(2).max(80), onePosterPerTicket: z.boolean().default(true) });
export const grantBody = z.object({ units: z.number().int().min(1).max(100_000), note: z.string().trim().min(3).max(200) });

@Injectable()
export class EventCampaignsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
  ) {}

  private async owned(ownerId: string, id: string) {
    const c = z.uuid().safeParse(id).success ? await this.prisma.eventCampaign.findFirst({ where: { id, ownerId }, include: { eligibilityRule: true } }) : null;
    if (!c) throw new NotFoundException("Campaign not found");
    return c;
  }

  /** Templates a campaign can use: the organizer's own published templates, then the marketplace. */
  async templates(ownerId: string) {
    const select = { id: true, title: true, slug: true, previewUrl: true, sizeLabel: true } as const;
    const [own, marketplace] = await Promise.all([
      this.prisma.template.findMany({ where: { ownerId, status: "PUBLISHED", currentVersionId: { not: null } }, orderBy: { updatedAt: "desc" }, select }),
      this.prisma.template.findMany({ where: { ...published, currentVersionId: { not: null } }, orderBy: { title: "asc" }, take: 200, select }),
    ]);
    return [...own.map((t) => ({ ...t, own: true })), ...marketplace.map((t) => ({ ...t, own: false }))];
  }

  async create(ownerId: string, input: z.infer<typeof createCampaignBody>, req?: AuthenticatedRequest) {
    // A marketplace template, or one of the organizer's own (never another organizer's).
    const template = await this.prisma.template.findFirst({
      where: { id: input.templateId, OR: [published, { ownerId, status: "PUBLISHED" }] },
      select: { id: true, currentVersionId: true },
    });
    if (!template?.currentVersionId) throw new NotFoundException("Template not found");
    const slug = `${slugify(input.name).slice(0, 50) || "poster"}-${randomBytes(4).toString("hex")}`;
    const sandbox = input.environment === "SANDBOX";
    const c = await this.prisma.$transaction(async (tx) => {
      const created = await tx.eventCampaign.create({
        data: {
          ownerId,
          templateId: template.id,
          templateVersionId: template.currentVersionId!,
          name: input.name,
          description: input.description ?? null,
          slug,
          environment: input.environment,
          capacity: sandbox ? SANDBOX_CAPACITY : 0,
          eligibilityRule: { create: { accessMode: "PUBLIC" } },
        },
      });
      if (sandbox) await tx.campaignUsageEntry.create({ data: { campaignId: created.id, kind: "SANDBOX_GRANT", units: SANDBOX_CAPACITY, note: "Sandbox test capacity" } });
      await this.audit.record({ actorId: ownerId, action: "event_campaign.create", resourceType: "event_campaign", resourceId: created.id, metadata: { environment: input.environment }, request: req }, tx);
      return created;
    });
    return { id: c.id, slug: c.slug };
  }

  async list(ownerId: string) {
    const rows = await this.prisma.eventCampaign.findMany({
      where: { ownerId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        environment: true,
        capacity: true,
        usedCount: true,
        endsAt: true,
        createdAt: true,
        template: { select: { title: true } },
        eligibilityRule: { select: { accessMode: true } },
        group: { select: { name: true } },
      },
    });
    return { data: rows.map((r) => ({ ...r, accessMode: r.eligibilityRule?.accessMode ?? "PUBLIC", eligibilityRule: undefined })) };
  }

  async get(ownerId: string, id: string) {
    const c = await this.prisma.eventCampaign.findFirst({
      where: { id, ownerId },
      include: {
        eligibilityRule: true,
        group: true,
        template: { select: { title: true, slug: true } },
        templateVersion: { select: { version: true, fields: true } },
      },
    });
    if (!c) throw new NotFoundException("Campaign not found");
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [participants, finalized, rendering, failed, decisions, usage] = await Promise.all([
      this.prisma.campaignParticipation.count({ where: { campaignId: id } }),
      this.prisma.campaignParticipation.count({ where: { campaignId: id, status: "FINALIZED" } }),
      this.prisma.campaignParticipation.count({ where: { campaignId: id, status: "RENDERING" } }),
      this.prisma.campaignParticipation.count({ where: { campaignId: id, status: "FAILED" } }),
      this.prisma.ticketVerificationLog.groupBy({ by: ["outcome"], where: { campaignId: id, createdAt: { gte: since } }, _count: true }),
      this.prisma.campaignUsageEntry.findMany({ where: { campaignId: id, kind: { not: "FINALIZATION" } }, orderBy: { createdAt: "desc" }, take: 20 }),
    ]);
    const fields = templateFields.parse(c.templateVersion.fields);
    return {
      ...c,
      templateVersion: { version: c.templateVersion.version },
      fields: fields.map((f) => ({ key: f.key, label: f.label, type: f.type, required: f.required })),
      fieldPolicies: parsePolicies(c.fieldPolicies),
      ticketSources: TICKET_SOURCES,
      publicUrl: `${this.env.APP_URL.replace(/\/$/, "")}/events/${c.slug}`,
      stats: {
        participants,
        finalized,
        rendering,
        failed,
        remaining: Math.max(0, c.capacity - c.usedCount),
        allowed24h: decisions.find((d) => d.outcome === "ALLOWED")?._count ?? 0,
        denied24h: decisions.find((d) => d.outcome === "DENIED")?._count ?? 0,
        errors24h: decisions.find((d) => d.outcome === "ERROR")?._count ?? 0,
      },
      capacityHistory: usage,
      packages: CAPACITY_PACKAGES,
    };
  }

  async update(ownerId: string, id: string, input: z.infer<typeof updateCampaignBody>, req?: AuthenticatedRequest) {
    const c = await this.owned(ownerId, id);
    if (c.status === "ENDED" && input.status && input.status !== "ENDED") throw new BadRequestException("An ended campaign can't be reopened. Create a new one.");
    if (input.groupId) {
      const g = await this.prisma.eventCampaignGroup.findFirst({ where: { id: input.groupId, ownerId } });
      if (!g) throw new NotFoundException("Group not found");
    }
    const startsAt = input.startsAt === undefined ? c.startsAt : input.startsAt ? new Date(input.startsAt) : null;
    const endsAt = input.endsAt === undefined ? c.endsAt : input.endsAt ? new Date(input.endsAt) : null;
    if (startsAt && endsAt && endsAt <= startsAt) throw new UnprocessableEntityException({ message: "The end must be after the start", fieldErrors: { endsAt: "Must be after the start" } });
    await this.prisma.eventCampaign.update({
      where: { id },
      data: {
        ...input,
        startsAt,
        endsAt,
        // Extending an ended window re-arms the "expired" notification.
        ...(input.endsAt !== undefined && (!endsAt || endsAt > new Date()) ? { expiredNotifiedAt: null } : {}),
      },
    });
    await this.audit.record({ actorId: ownerId, action: "event_campaign.update", resourceType: "event_campaign", resourceId: id, metadata: input as Prisma.InputJsonValue, request: req });
    return this.get(ownerId, id);
  }

  /**
   * Ticket access rule. Every integration must belong to the organizer and match the campaign's
   * environment; ticket-based modes need at least one integration and one event ID.
   */
  async setEligibility(ownerId: string, id: string, input: z.infer<typeof eligibilityBody>, req?: AuthenticatedRequest) {
    const c = await this.owned(ownerId, id);
    const errors: Record<string, string> = {};
    const integrations = await this.prisma.developerIntegration.findMany({
      where: { id: { in: input.allowedIntegrationIds }, ownerId, environment: c.environment, status: { not: "REVOKED" } },
      select: { id: true },
    });
    if (integrations.length !== new Set(input.allowedIntegrationIds).size) errors.allowedIntegrationIds = `Choose your own ${c.environment === "SANDBOX" ? "sandbox" : "live"} integrations`;
    if (input.accessMode !== "PUBLIC") {
      if (!input.allowedIntegrationIds.length) errors.allowedIntegrationIds ??= "Connect at least one integration";
      if (!input.allowedEventIds.length) errors.allowedEventIds = "Add the event ID from your ticketing system";
    }
    if (input.accessMode === "CATEGORY_RESTRICTED" && !input.allowedCategoryIds.length && !input.allowedCategoryNames.length) {
      errors.allowedCategoryIds = "Choose at least one ticket category";
    }
    if (input.accessMode === "ALLOWLIST_RESTRICTED" && !input.allowedTicketKeys.length) errors.allowedTicketKeys = "Add at least one ticket";
    if (Object.keys(errors).length) throw new UnprocessableEntityException({ message: "Check the ticket access settings", fieldErrors: errors });
    const data = {
      accessMode: input.accessMode,
      allowedIntegrationIds: [...new Set(input.allowedIntegrationIds)],
      allowedEventIds: [...new Set(input.allowedEventIds)],
      allowedCategoryIds: [...new Set(input.allowedCategoryIds)],
      allowedCategoryNames: [...new Set(input.allowedCategoryNames)],
      permittedStatuses: [...new Set(input.permittedStatuses)],
      allowedTicketKeys: [...new Set(input.allowedTicketKeys)],
      configuration: input.configuration as Prisma.InputJsonValue,
    };
    await this.prisma.campaignEligibilityRule.upsert({ where: { campaignId: id }, create: { campaignId: id, ...data }, update: data });
    await this.audit.record({
      actorId: ownerId,
      action: "event_campaign.eligibility.update",
      resourceType: "event_campaign",
      resourceId: id,
      metadata: { ...data, allowedTicketKeys: data.allowedTicketKeys.length } as Prisma.InputJsonValue,
      request: req,
    });
    return this.get(ownerId, id);
  }

  async setFieldPolicies(ownerId: string, id: string, input: unknown, req?: AuthenticatedRequest) {
    const c = await this.prisma.eventCampaign.findFirst({ where: { id, ownerId }, include: { templateVersion: { select: { fields: true } } } });
    if (!c) throw new NotFoundException("Campaign not found");
    const parsed = fieldPolicies.safeParse(input);
    if (!parsed.success) throw new UnprocessableEntityException({ message: "Invalid field settings", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
    const fields = templateFields.parse(c.templateVersion.fields);
    const errors: Record<string, string> = {};
    for (const [key, p] of Object.entries(parsed.data)) {
      const f = fields.find((x) => x.key === key);
      if (!f) errors[key] = "Not a field of this template";
      else if (p.source && !["text", "multiline", "select"].includes(f.type)) errors[key] = "Ticket data can only fill text fields";
      else if (p.mode === "HIDDEN" && f.required && !p.source && !f.default) errors[key] = "A hidden required field needs a ticket field or a default";
    }
    if (Object.keys(errors).length) throw new UnprocessableEntityException({ message: "Check the field settings", fieldErrors: errors });
    await this.prisma.eventCampaign.update({ where: { id }, data: { fieldPolicies: parsed.data as Prisma.InputJsonValue } });
    await this.audit.record({ actorId: ownerId, action: "event_campaign.fields.update", resourceType: "event_campaign", resourceId: id, metadata: parsed.data as Prisma.InputJsonValue, request: req });
    return this.get(ownerId, id);
  }

  async activity(ownerId: string, id: string) {
    await this.owned(ownerId, id);
    const [logs, byReason] = await Promise.all([
      this.prisma.ticketVerificationLog.findMany({ where: { campaignId: id }, orderBy: { createdAt: "desc" }, take: 200 }),
      this.prisma.ticketVerificationLog.groupBy({ by: ["outcome", "reasonCode"], where: { campaignId: id }, _count: true }),
    ]);
    return { data: logs, summary: byReason.map((r) => ({ outcome: r.outcome, reasonCode: r.reasonCode, count: r._count })) };
  }

  async participants(ownerId: string, id: string) {
    await this.owned(ownerId, id);
    const rows = await this.prisma.campaignParticipation.findMany({
      where: { campaignId: id },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        id: true,
        source: true,
        status: true,
        renderCount: true,
        createdAt: true,
        finalizedAt: true,
        renderError: true,
        ticket: { select: { externalEventId: true, externalTicketId: true, ticket: { select: { categoryName: true, status: true } } } },
      },
    });
    return { data: rows };
  }

  groups(ownerId: string) {
    return this.prisma.eventCampaignGroup.findMany({ where: { ownerId }, orderBy: { createdAt: "desc" }, include: { _count: { select: { campaigns: true, entitlements: true } } } });
  }

  createGroup(ownerId: string, input: z.infer<typeof groupBody>) {
    return this.prisma.eventCampaignGroup.create({ data: { ownerId, ...input } });
  }

  async updateGroup(ownerId: string, id: string, input: Partial<z.infer<typeof groupBody>>) {
    const g = await this.prisma.eventCampaignGroup.findFirst({ where: { id, ownerId } });
    if (!g) throw new NotFoundException("Group not found");
    return this.prisma.eventCampaignGroup.update({ where: { id }, data: input });
  }

  adminList() {
    return this.prisma.eventCampaign.findMany({
      orderBy: { createdAt: "desc" },
      take: 300,
      select: {
        id: true,
        name: true,
        status: true,
        environment: true,
        capacity: true,
        usedCount: true,
        createdAt: true,
        owner: { select: { name: true, email: true } },
        eligibilityRule: { select: { accessMode: true } },
      },
    });
  }

  /** Staff-only: complimentary capacity (audited; shows in the campaign's capacity history). */
  async grant(actorId: string, id: string, input: z.infer<typeof grantBody>, req?: AuthenticatedRequest) {
    const exists = await this.prisma.eventCampaign.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new NotFoundException("Campaign not found");
    return this.prisma.$transaction(async (tx) => {
      await tx.campaignUsageEntry.create({ data: { campaignId: id, kind: "CAPACITY_GRANT", units: input.units, actorId, note: input.note } });
      const c = await tx.eventCampaign.update({ where: { id }, data: { capacity: { increment: input.units } } });
      await enqueueWebhook(tx, {
        campaignId: id,
        type: "campaign.capacity_upgraded",
        dedupeKey: `capacity_grant:${c.capacity}:${Date.now()}`,
        data: { added: input.units, capacity: c.capacity, used: c.usedCount, remaining: c.capacity - c.usedCount },
      });
      await enqueueCapacityEvents(tx, c);
      await this.audit.record({ actorId, action: "event_campaign.capacity.grant", resourceType: "event_campaign", resourceId: id, metadata: input, request: req }, tx);
      return { capacity: c.capacity, used: c.usedCount };
    });
  }
}
