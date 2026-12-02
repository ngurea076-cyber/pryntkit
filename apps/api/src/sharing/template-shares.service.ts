import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { applyFields, defaultValues, designDocument, templateFields } from "@pryntkit/design-schema";
import type { PrismaClient, TemplateSharePermission } from "@pryntkit/db";
import { escapeHtml, renderLayout, sendEmail } from "@pryntkit/email";
import { renderSvg } from "@pryntkit/renderer";
import { z } from "zod";
import { TemplateAssetsService } from "../admin/assets/template-assets.controller.js";
import { cardSelect, toCard } from "../catalog/catalog.service.js";
import { ENV, type Env } from "../config/env.js";
import { EntitlementsService } from "../payments/entitlements.service.js";
import { PRISMA } from "../prisma/prisma.service.js";

export const inviteBody = z.object({
  email: z.email().max(254).transform((e) => e.trim().toLowerCase()),
  permission: z.enum(["VIEW", "USE"]).default("USE"),
  /** ISO date-time; omit for no expiry. */
  expiresAt: z.iso.datetime({ offset: true }).optional().nullable(),
});

/** Same rule as sign-up: when verification is required, only verified addresses unlock invites. */
const verificationRequired = () => process.env.AUTH_REQUIRE_EMAIL_VERIFICATION !== "false";

const RANK: Record<TemplateSharePermission, number> = { VIEW: 1, USE: 2 };

@Injectable()
export class TemplateSharesService {
  private readonly log = new Logger(TemplateSharesService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ENV) private readonly env: Env,
    private readonly entitlements: EntitlementsService,
    private readonly assets: TemplateAssetsService,
  ) {}

  /** The user's email if it may be used to unlock invitations (verified when verification is required). */
  private async inviteEmail(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } });
    if (!user || (verificationRequired() && !user.emailVerified)) return null;
    return user.email.toLowerCase();
  }

  /** Active (not revoked, not expired) share of `templateId` for this user with at least `min` permission. */
  async activeShare(userId: string, templateId: string, min: TemplateSharePermission = "VIEW", now = new Date()) {
    const email = await this.inviteEmail(userId);
    if (!email) return null;
    const share = await this.prisma.templateShare.findFirst({
      where: { templateId, email, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      select: { id: true, permission: true, expiresAt: true },
    });
    return share && RANK[share.permission] >= RANK[min] ? share : null;
  }

  // ── Admin ───────────────────────────────────────────────────────

  private async privateTemplate(id: string) {
    const t = await this.prisma.template.findUnique({ where: { id }, select: { id: true, slug: true, title: true, isPrivate: true, status: true, ownerId: true } });
    if (!t || t.ownerId) throw new NotFoundException("Template not found");
    return t;
  }

  async list(templateId: string) {
    await this.privateTemplate(templateId);
    const rows = await this.prisma.templateShare.findMany({
      where: { templateId },
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, permission: true, expiresAt: true, revokedAt: true, createdAt: true, invitedBy: { select: { name: true } } },
    });
    const now = new Date();
    return {
      data: rows.map((r) => ({
        ...r,
        invitedBy: r.invitedBy?.name ?? null,
        status: r.revokedAt ? "revoked" : r.expiresAt && r.expiresAt <= now ? "expired" : "active",
      })),
    };
  }

  async invite(actorId: string, templateId: string, input: z.infer<typeof inviteBody>) {
    const t = await this.privateTemplate(templateId);
    if (!t.isPrivate) throw new BadRequestException("Make the template private before inviting people");
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && expiresAt <= new Date()) throw new BadRequestException("The expiry date must be in the future");

    const share = await this.prisma.templateShare.upsert({
      where: { templateId_email: { templateId, email: input.email } },
      create: { templateId, email: input.email, permission: input.permission, expiresAt, invitedById: actorId },
      // Re-inviting restores a revoked share and updates its permission and expiry.
      update: { permission: input.permission, expiresAt, revokedAt: null, invitedById: actorId },
      select: { id: true, email: true, permission: true, expiresAt: true },
    });

    const inviter = await this.prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
    const url = `${this.env.APP_URL.replace(/\/$/, "")}/shared/${t.slug}`;
    const can = input.permission === "USE" ? "view and customize" : "view";
    const layout = renderLayout({
      preheader: `You've been invited to ${can} a private design.`,
      heading: "You've been invited to a private design",
      paragraphs: [
        `${inviter?.name ?? "The PryntKit team"} invited you to ${can} “${t.title}” on PryntKit.`,
        `Sign in or create a free account with this email address (${input.email}) to open it.`,
      ],
      action: { label: "Open the design", url },
      footnote: expiresAt
        ? `This invitation expires on ${expiresAt.toUTCString()}.`
        : "If you weren't expecting this, you can ignore this email.",
    });
    try {
      await sendEmail({ to: input.email, subject: `You're invited: ${t.title}`, ...layout, idempotencyKey: `share-${share.id}-${Date.now()}` });
    } catch (e) {
      // The share stays valid; the admin can copy the link and send it another way.
      this.log.warn(`Invitation email to ${escapeHtml(input.email)} failed: ${(e as Error).message}`);
      return { ...share, emailSent: false, url };
    }
    return { ...share, emailSent: true, url };
  }

  async revoke(templateId: string, shareId: string) {
    const { count } = await this.prisma.templateShare.updateMany({ where: { id: shareId, templateId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (count === 0) throw new NotFoundException("Invitation not found");
    return { revoked: true };
  }

  // ── Invitee ─────────────────────────────────────────────────────

  async sharedWithMe(userId: string) {
    const email = await this.inviteEmail(userId);
    if (!email) return { data: [], verificationRequired: true };
    const now = new Date();
    const shares = await this.prisma.templateShare.findMany({
      where: {
        email,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        template: { isPrivate: true, status: "PUBLISHED", ownerId: null },
      },
      orderBy: { createdAt: "desc" },
      select: { permission: true, expiresAt: true, createdAt: true, template: { select: cardSelect } },
    });
    return {
      data: shares.map((s) => ({
        ...toCard(s.template),
        // Private templates have no public preview: fall back to the invitee-only preview image.
        ...(s.template.thumbnailKey ? {} : { thumbnailUrl: `/api/v1/me/shared-templates/${s.template.slug}/preview.svg` }),
        permission: s.permission,
        shareExpiresAt: s.expiresAt,
        sharedAt: s.createdAt,
      })),
      verificationRequired: false,
    };
  }

  private async sharedTemplate(userId: string, slug: string) {
    const t = await this.prisma.template.findFirst({
      where: { slug, isPrivate: true, status: "PUBLISHED", ownerId: null },
      select: { ...cardSelect, description: true, currentVersion: { select: { document: true, fields: true } } },
    });
    // Same response for "no such template" and "not invited".
    if (!t) throw new NotFoundException("Design not found");
    const share = await this.activeShare(userId, t.id);
    if (!share) throw new NotFoundException("Design not found");
    return { t, share };
  }

  async sharedDetail(userId: string, slug: string) {
    const { t, share } = await this.sharedTemplate(userId, slug);
    const access = t.access === "PREMIUM" ? await this.entitlements.access(userId, t.id) : null;
    return {
      ...toCard(t),
      description: t.description,
      customizable: !!t.currentVersion,
      permission: share.permission,
      shareExpiresAt: share.expiresAt,
      purchase: access ? { active: access.active, expiresAt: access.expiresAt } : null,
    };
  }

  /** Preview image for invitees (private templates have no public preview). */
  async sharedPreviewSvg(userId: string, slug: string) {
    const { t } = await this.sharedTemplate(userId, slug);
    if (!t.currentVersion) throw new NotFoundException("Preview not found");
    const document = designDocument.parse(t.currentVersion.document);
    const fields = templateFields.parse(t.currentVersion.fields);
    const assets = await this.assets.embedMap([document]);
    return renderSvg(applyFields(document, fields, defaultValues(fields)), { imageResolver: TemplateAssetsService.resolverWith(assets) });
  }
}
