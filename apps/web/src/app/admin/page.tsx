import { hasPermission } from "@pryntkit/auth/permissions";
import { Card, CardDescription, CardHeader, CardTitle } from "@pryntkit/ui/components/card";
import { getPrisma } from "@pryntkit/db";
import type { Metadata } from "next";
import Link from "next/link";
import { kes } from "@/components/admin/admin-ui";
import { optionalUserApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Admin overview" };
export const dynamic = "force-dynamic";

interface Overview {
  revenue30dCents: number;
  paidOrders30d: number;
  pendingCheckouts24h: number;
  designs30d: number;
  newContactMessages: number;
  publishedTemplates: number;
}

export default async function AdminOverviewPage() {
  const session = await requireStaff("/admin");
  const prisma = getPrisma();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [totalUsers, newUsers, overview] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: since } } }),
    hasPermission(session.user.role, { analytics: ["read"] }) ? optionalUserApi<Overview>("/admin/overview") : Promise.resolve(null),
  ]);

  const stats: { label: string; value: string; href?: string }[] = [
    { label: "Registered users", value: totalUsers.toLocaleString("en-KE"), href: "/admin/users" },
    { label: "New users (30 days)", value: newUsers.toLocaleString("en-KE") },
    ...(overview
      ? [
          { label: "Revenue (30 days)", value: kes(overview.revenue30dCents), href: "/admin/orders?status=PAID" },
          { label: "Paid orders (30 days)", value: overview.paidOrders30d.toLocaleString("en-KE"), href: "/admin/orders?status=PAID" },
          { label: "Pending checkouts (24 h)", value: overview.pendingCheckouts24h.toLocaleString("en-KE"), href: "/admin/orders?status=PENDING" },
          { label: "Designs created (30 days)", value: overview.designs30d.toLocaleString("en-KE") },
          { label: "Published templates", value: overview.publishedTemplates.toLocaleString("en-KE"), href: "/admin/templates" },
          { label: "New contact messages", value: overview.newContactMessages.toLocaleString("en-KE"), href: "/admin/messages?status=NEW" },
        ]
      : []),
  ];

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-[28px] font-medium">Overview</h1>
        <p className="text-muted-foreground">Signed in as {session.user.name}.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => {
          const card = (
            <Card className="gap-2 transition-colors hover:bg-surface">
              <CardHeader>
                <CardDescription>{s.label}</CardDescription>
                <CardTitle className="text-3xl font-medium tabular-nums">{s.value}</CardTitle>
              </CardHeader>
            </Card>
          );
          return s.href ? (
            <Link key={s.label} href={s.href as never}>
              {card}
            </Link>
          ) : (
            <div key={s.label}>{card}</div>
          );
        })}
      </div>
    </div>
  );
}
