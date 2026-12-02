import { Inject, Injectable } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@pryntkit/db";
import { PRISMA } from "../prisma/prisma.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;

type Tx = Prisma.TransactionClient;

export interface TemplateAccess {
  active: boolean;
  /** When current access ends (or ended), if the user ever had access. */
  expiresAt: Date | null;
}

/**
 * Business rule: each purchase grants N days. If bought while access is still active, the new
 * period starts when the current one ends ("extend from the later of the existing expiry or the
 * new verified payment time"), so customers never lose days.
 */
export function nextWindow(latestExpiry: Date | null, paidAt: Date, days: number): { startsAt: Date; expiresAt: Date } {
  const startsAt = latestExpiry && latestExpiry > paidAt ? latestExpiry : paidAt;
  return { startsAt, expiresAt: new Date(startsAt.getTime() + days * DAY_MS) };
}

@Injectable()
export class EntitlementsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async access(userId: string, templateId: string, now = new Date(), db: Tx | PrismaClient = this.prisma): Promise<TemplateAccess> {
    const [active, latest] = await Promise.all([
      db.entitlement.findFirst({
        where: { userId, templateId, startsAt: { lte: now }, expiresAt: { gt: now } },
        orderBy: { expiresAt: "desc" },
        select: { id: true },
      }),
      db.entitlement.findFirst({ where: { userId, templateId }, orderBy: { expiresAt: "desc" }, select: { expiresAt: true } }),
    ]);
    return { active: !!active, expiresAt: latest?.expiresAt ?? null };
  }

  /** Grants access inside the caller's transaction (fulfilment). Idempotent per order item + template. */
  async grant(
    tx: Tx,
    input: {
      userId: string;
      templateId: string;
      days: number;
      paidAt: Date;
      source: "PURCHASE" | "BUNDLE" | "ADMIN_GRANT";
      orderItemId: string | null;
    },
  ) {
    if (input.orderItemId) {
      const existing = await tx.entitlement.findUnique({
        where: { orderItemId_templateId: { orderItemId: input.orderItemId, templateId: input.templateId } },
      });
      if (existing) return existing;
    }
    const latest = await tx.entitlement.findFirst({
      where: { userId: input.userId, templateId: input.templateId },
      orderBy: { expiresAt: "desc" },
      select: { expiresAt: true },
    });
    const window = nextWindow(latest?.expiresAt ?? null, input.paidAt, input.days);
    return tx.entitlement.create({
      data: {
        userId: input.userId,
        templateId: input.templateId,
        source: input.source,
        orderItemId: input.orderItemId,
        ...window,
      },
    });
  }

  /** Purchases page: one row per template with current status. */
  async list(userId: string, now = new Date()) {
    const rows = await this.prisma.entitlement.findMany({
      where: { userId },
      orderBy: { expiresAt: "desc" },
      select: {
        templateId: true,
        startsAt: true,
        expiresAt: true,
        source: true,
        template: { select: { slug: true, title: true, previewUrl: true, priceCents: true, sizeLabel: true } },
      },
    });
    const byTemplate = new Map<string, (typeof rows)[number]>();
    for (const r of rows) if (!byTemplate.has(r.templateId)) byTemplate.set(r.templateId, r);
    return {
      data: [...byTemplate.values()].map((r) => ({
        templateId: r.templateId,
        template: r.template,
        expiresAt: r.expiresAt,
        active: rows.some((x) => x.templateId === r.templateId && x.startsAt <= now && x.expiresAt > now),
        source: r.source,
      })),
    };
  }
}
