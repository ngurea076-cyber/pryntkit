import { BadRequestException, Controller, ForbiddenException, Get, Inject, Injectable, Module, Query, Res } from "@nestjs/common";
import { hasPermission } from "@pryntkit/auth/permissions";
import type { PrismaClient } from "@pryntkit/db";
import type { Response } from "express";
import { z } from "zod";
import { CurrentUser, RequirePermissions } from "../../auth/auth.decorators.js";
import type { RequestUser } from "../../auth/auth.types.js";
import { ZodPipe } from "../../common/zod-validation.pipe.js";
import { PRISMA } from "../../prisma/prisma.service.js";

const TZ = "Africa/Nairobi";
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const reportQuery = z.object({ from: isoDate.optional(), to: isoDate.optional() });
export const exportQuery = reportQuery.extend({ type: z.enum(["daily", "orders", "templates"]).default("daily") });

/** Calendar dates in Nairobi time → UTC instants [start, endExclusive). Default: last 30 days. */
export function resolveRange(q: { from?: string; to?: string }, today = new Date()) {
  const nairobiToday = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(today);
  const to = q.to ?? nairobiToday;
  const from = q.from ?? new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10);
  if (from > to) throw new BadRequestException("The start date must be before the end date");
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > 366) throw new BadRequestException("Choose a range of at most one year");
  // Nairobi is UTC+3 all year (no DST).
  const start = new Date(Date.parse(`${from}T00:00:00+03:00`));
  const end = new Date(Date.parse(`${to}T00:00:00+03:00`) + 86_400_000);
  return { from, to, start, end, days };
}

/** CSV cell with spreadsheet formula-injection protection. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

@Injectable()
export class ReportsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async report(q: z.infer<typeof reportQuery>) {
    const { from, to, start, end, days } = resolveRange(q);
    const paid = { status: "PAID" as const, paidAt: { gte: start, lt: end } };

    const [totals, fees, newUsers, designs, daily, dailyUsers, dailyDesigns, byItem, byChannel, byKind, campaigns, topCustomers, pendingAbandoned] =
      await Promise.all([
        this.prisma.order.aggregate({ where: paid, _sum: { totalCents: true, discountCents: true, subtotalCents: true }, _count: true }),
        this.prisma.payment.aggregate({ where: { status: "SUCCESS", paidAt: { gte: start, lt: end } }, _sum: { feesCents: true } }),
        this.prisma.user.count({ where: { createdAt: { gte: start, lt: end } } }),
        this.prisma.design.count({ where: { createdAt: { gte: start, lt: end } } }),
        this.prisma.$queryRaw<{ day: string; revenue: bigint; orders: bigint }[]>`
          SELECT to_char(("paidAt" AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS day,
                 COALESCE(SUM("totalCents"), 0)::bigint AS revenue, COUNT(*)::bigint AS orders
          FROM "orders" WHERE "status" = 'PAID' AND "paidAt" >= ${start} AND "paidAt" < ${end}
          GROUP BY 1`,
        this.prisma.$queryRaw<{ day: string; n: bigint }[]>`
          SELECT to_char(("createdAt" AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS day, COUNT(*)::bigint AS n
          FROM "users" WHERE "createdAt" >= ${start} AND "createdAt" < ${end} GROUP BY 1`,
        this.prisma.$queryRaw<{ day: string; n: bigint }[]>`
          SELECT to_char(("createdAt" AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS day, COUNT(*)::bigint AS n
          FROM "designs" WHERE "createdAt" >= ${start} AND "createdAt" < ${end} GROUP BY 1`,
        this.prisma.$queryRaw<{ templateId: string | null; bundleId: string | null; title: string | null; category: string | null; revenue: bigint; units: bigint }[]>`
          SELECT oi."templateId", oi."bundleId", COALESCE(t."title", b."title") AS title, c."name" AS category,
                 SUM(o."totalCents")::bigint AS revenue, COUNT(*)::bigint AS units
          FROM "order_items" oi
          JOIN "orders" o ON o."id" = oi."orderId"
          LEFT JOIN "templates" t ON t."id" = oi."templateId"
          LEFT JOIN "categories" c ON c."id" = t."categoryId"
          LEFT JOIN "template_bundles" b ON b."id" = oi."bundleId"
          WHERE o."status" = 'PAID' AND o."paidAt" >= ${start} AND o."paidAt" < ${end}
          GROUP BY 1, 2, 3, 4 ORDER BY revenue DESC`,
        this.prisma.$queryRaw<{ channel: string | null; revenue: bigint; orders: bigint }[]>`
          SELECT p."channel", SUM(p."amountCents")::bigint AS revenue, COUNT(*)::bigint AS orders
          FROM "payments" p WHERE p."status" = 'SUCCESS' AND p."paidAt" >= ${start} AND p."paidAt" < ${end}
          GROUP BY 1 ORDER BY revenue DESC`,
        this.prisma.order.groupBy({ by: ["kind"], where: paid, _sum: { totalCents: true }, _count: true }),
        this.prisma.$queryRaw<{ id: string; name: string; code: string | null; redemptions: bigint; discount: bigint; revenue: bigint }[]>`
          SELECT c."id", c."name", c."code", COUNT(r."id")::bigint AS redemptions,
                 COALESCE(SUM(r."discountCents"), 0)::bigint AS discount, COALESCE(SUM(o."totalCents"), 0)::bigint AS revenue
          FROM "campaign_redemptions" r
          JOIN "campaigns" c ON c."id" = r."campaignId"
          JOIN "orders" o ON o."id" = r."orderId"
          WHERE r."createdAt" >= ${start} AND r."createdAt" < ${end}
          GROUP BY 1, 2, 3 ORDER BY discount DESC`,
        this.prisma.$queryRaw<{ name: string; email: string; orders: bigint; spent: bigint }[]>`
          SELECT u."name", u."email", COUNT(o."id")::bigint AS orders, SUM(o."totalCents")::bigint AS spent
          FROM "orders" o JOIN "users" u ON u."id" = o."userId"
          WHERE o."status" = 'PAID' AND o."paidAt" >= ${start} AND o."paidAt" < ${end}
          GROUP BY 1, 2 ORDER BY spent DESC LIMIT 10`,
        this.prisma.order.count({ where: { status: { in: ["PENDING", "FAILED"] }, createdAt: { gte: start, lt: end } } }),
      ]);

    // Template engagement (views are cumulative counters; designs and purchases are in-range).
    const topTemplateIds = byItem.filter((r) => r.templateId).map((r) => r.templateId!);
    const designCounts = await this.prisma.design.groupBy({ by: ["templateId"], where: { createdAt: { gte: start, lt: end } }, _count: true });
    const engagementIds = [...new Set([...topTemplateIds, ...designCounts.map((d) => d.templateId)])];
    const templates = await this.prisma.template.findMany({
      where: { id: { in: engagementIds } },
      select: { id: true, title: true, slug: true, viewCount: true, access: true },
    });
    const designsBy = new Map(designCounts.map((d) => [d.templateId, d._count]));
    const revenueBy = new Map(byItem.filter((r) => r.templateId).map((r) => [r.templateId!, r]));

    // Fill every day in the range (charts need zeros, not gaps).
    const map = <T extends { day: string }>(rows: T[]) => new Map(rows.map((r) => [r.day, r]));
    const dRev = map(daily);
    const dUsers = map(dailyUsers);
    const dDesigns = map(dailyDesigns);
    const series = Array.from({ length: days }, (_, i) => {
      const day = new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
      return {
        day,
        revenueCents: Number(dRev.get(day)?.revenue ?? 0),
        orders: Number(dRev.get(day)?.orders ?? 0),
        newUsers: Number(dUsers.get(day)?.n ?? 0),
        designs: Number(dDesigns.get(day)?.n ?? 0),
      };
    });

    const revenue = totals._sum.totalCents ?? 0;
    const orders = totals._count;
    return {
      range: { from, to, days, timezone: TZ },
      summary: {
        revenueCents: revenue,
        grossCents: totals._sum.subtotalCents ?? 0,
        discountCents: totals._sum.discountCents ?? 0,
        feesCents: fees._sum.feesCents ?? 0,
        netAfterFeesCents: revenue - (fees._sum.feesCents ?? 0),
        paidOrders: orders,
        averageOrderCents: orders ? Math.round(revenue / orders) : 0,
        unpaidCheckouts: pendingAbandoned,
        newUsers,
        designsCreated: designs,
      },
      series,
      byProduct: byItem.map((r) => ({
        kind: r.templateId ? "template" : "bundle",
        title: r.title ?? "(deleted)",
        category: r.category,
        revenueCents: Number(r.revenue),
        units: Number(r.units),
      })),
      byCategory: Object.values(
        byItem.reduce<Record<string, { category: string; revenueCents: number; units: number }>>((acc, r) => {
          const key = r.category ?? (r.bundleId ? "Bundles" : "Other");
          acc[key] ??= { category: key, revenueCents: 0, units: 0 };
          acc[key].revenueCents += Number(r.revenue);
          acc[key].units += Number(r.units);
          return acc;
        }, {}),
      ).sort((a, b) => b.revenueCents - a.revenueCents),
      byChannel: byChannel.map((r) => ({ channel: r.channel ?? "unknown", revenueCents: Number(r.revenue), orders: Number(r.orders) })),
      byKind: byKind.map((k) => ({ kind: k.kind, revenueCents: k._sum.totalCents ?? 0, orders: k._count })),
      campaigns: campaigns.map((c) => ({ id: c.id, name: c.name, code: c.code, redemptions: Number(c.redemptions), discountCents: Number(c.discount), revenueCents: Number(c.revenue) })),
      topCustomers: topCustomers.map((c) => ({ name: c.name, email: c.email, orders: Number(c.orders), spentCents: Number(c.spent) })),
      templates: templates
        .map((t) => ({
          title: t.title,
          slug: t.slug,
          access: t.access,
          viewsAllTime: t.viewCount,
          designsInRange: designsBy.get(t.id) ?? 0,
          purchasesInRange: Number(revenueBy.get(t.id)?.units ?? 0),
          revenueCents: Number(revenueBy.get(t.id)?.revenue ?? 0),
        }))
        .sort((a, b) => b.revenueCents - a.revenueCents || b.designsInRange - a.designsInRange)
        .slice(0, 20),
    };
  }

  async exportCsv(q: z.infer<typeof exportQuery>) {
    const r = await this.report(q);
    if (q.type === "daily") {
      return toCsv(
        ["date", "revenue_kes", "paid_orders", "new_users", "designs_created"],
        r.series.map((d) => [d.day, (d.revenueCents / 100).toFixed(2), d.orders, d.newUsers, d.designs]),
      );
    }
    if (q.type === "templates") {
      return toCsv(
        ["template", "access", "views_all_time", "designs_in_range", "purchases_in_range", "revenue_kes"],
        r.templates.map((t) => [t.title, t.access, t.viewsAllTime, t.designsInRange, t.purchasesInRange, (t.revenueCents / 100).toFixed(2)]),
      );
    }
    const { start, end } = resolveRange(q);
    const orders = await this.prisma.order.findMany({
      where: { createdAt: { gte: start, lt: end } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, status: true, kind: true, subtotalCents: true, discountCents: true, totalCents: true, couponCode: true, createdAt: true, paidAt: true,
        user: { select: { email: true } },
        items: { select: { description: true } },
        payments: { orderBy: { createdAt: "desc" }, take: 1, select: { reference: true, channel: true, feesCents: true } },
      },
    });
    return toCsv(
      ["order_id", "created_at", "paid_at", "status", "kind", "customer_email", "items", "subtotal_kes", "discount_kes", "total_kes", "coupon", "payment_reference", "channel", "fees_kes"],
      orders.map((o) => [
        o.id, o.createdAt.toISOString(), o.paidAt?.toISOString() ?? "", o.status, o.kind, o.user.email,
        o.items.map((i) => i.description).join("; "), (o.subtotalCents / 100).toFixed(2), (o.discountCents / 100).toFixed(2),
        (o.totalCents / 100).toFixed(2), o.couponCode ?? "", o.payments[0]?.reference ?? "", o.payments[0]?.channel ?? "",
        o.payments[0]?.feesCents ? (o.payments[0].feesCents / 100).toFixed(2) : "",
      ]),
    );
  }
}

@Controller("admin/reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @RequirePermissions({ analytics: ["read"] })
  report(@Query(new ZodPipe(reportQuery)) q: z.infer<typeof reportQuery>) {
    return this.reports.report(q);
  }

  /** Orders export includes customer emails, so it also needs customer:export. */
  @Get("export")
  @RequirePermissions({ analytics: ["read"] })
  async export(@CurrentUser() user: RequestUser, @Query(new ZodPipe(exportQuery)) q: z.infer<typeof exportQuery>, @Res() res: Response) {
    if (q.type === "orders" && !hasPermission(user.role, { customer: ["export"] })) {
      throw new ForbiddenException("Exporting orders (with customer emails) needs the customer export permission");
    }
    const csv = await this.reports.exportCsv(q);
    const { from, to } = resolveRange(q);
    res
      .status(200)
      .setHeader("Content-Type", "text/csv; charset=utf-8")
      .setHeader("Content-Disposition", `attachment; filename="pryntkit-${q.type}-${from}-to-${to}.csv"`)
      .setHeader("Cache-Control", "private, no-store")
      .send(`﻿${csv}`);
  }
}

@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
