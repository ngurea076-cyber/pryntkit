import { Link } from "react-router-dom";
import { kes } from "@/components/admin/admin-format";
import { useAuth } from "../../lib/auth";
import { Card, Spinner } from "../../components/ui";
import { AdminHeading, useResource } from "./shared";

interface Overview {
  totalUsers: number;
  newUsers30d: number;
  revenue30dCents: number;
  paidOrders30d: number;
  pendingCheckouts24h: number;
  designs30d: number;
  newContactMessages: number;
  publishedTemplates: number;
}

/** Admin overview: headline numbers for the last 30 days (port of the old admin overview). */
export function AdminOverview() {
  const { user } = useAuth();
  const { data, loading } = useResource<Overview | null>("/admin/overview", null);
  if (loading || !data) return <Spinner />;

  const n = (v: number) => v.toLocaleString("en-KE");
  const stats: { label: string; value: string; to?: string }[] = [
    { label: "Registered users", value: n(data.totalUsers), to: "/admin/users" },
    { label: "New users (30 days)", value: n(data.newUsers30d) },
    { label: "Revenue (30 days)", value: kes(data.revenue30dCents), to: "/admin/orders?status=PAID" },
    { label: "Paid orders (30 days)", value: n(data.paidOrders30d), to: "/admin/orders?status=PAID" },
    { label: "Pending checkouts (24 h)", value: n(data.pendingCheckouts24h), to: "/admin/orders?status=PENDING" },
    { label: "Designs created (30 days)", value: n(data.designs30d) },
    { label: "Published templates", value: n(data.publishedTemplates), to: "/admin/templates" },
    { label: "New contact messages", value: n(data.newContactMessages), to: "/admin/messages" },
  ];

  return (
    <div className="grid gap-6">
      <AdminHeading title="Overview" description={`Signed in as ${user?.name ?? ""}.`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => {
          const card = (
            <Card className="grid gap-2 p-5 transition-colors hover:bg-surface">
              <p className="text-sm text-muted-foreground">{s.label}</p>
              <p className="text-3xl font-medium tabular-nums">{s.value}</p>
            </Card>
          );
          return s.to ? <Link key={s.label} to={s.to}>{card}</Link> : <div key={s.label}>{card}</div>;
        })}
      </div>
    </div>
  );
}
