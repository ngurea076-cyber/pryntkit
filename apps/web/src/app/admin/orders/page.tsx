import { hasPermission } from "@pryntkit/auth/permissions";
import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import type { Metadata } from "next";
import { ReconcileButton } from "@/components/admin/admin-actions";
import { AdminHeading, dateTime, FilterForm, kes, Pager } from "@/components/admin/admin-ui";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Orders & payments" };

interface OrderRow {
  id: string;
  kind: string;
  status: "PENDING" | "PAID" | "FAILED" | "CANCELLED" | "REFUNDED";
  totalCents: number;
  createdAt: string;
  paidAt: string | null;
  user: { name: string; email: string };
  items: { description: string }[];
  payment: { reference: string; status: string; channel: string | null; feesCents: number | null; failureReason: string | null } | null;
}

const VARIANT = { PAID: "success", PENDING: "outline", FAILED: "destructive", CANCELLED: "secondary", REFUNDED: "secondary" } as const;
const STATUSES = ["PAID", "PENDING", "FAILED", "CANCELLED", "REFUNDED"].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() }));

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const session = await requireStaff("/admin/orders", { order: ["read"] });
  const sp = await searchParams;
  const params = new URLSearchParams();
  if (sp.q) params.set("q", sp.q.slice(0, 120));
  if (sp.status && STATUSES.some((s) => s.value === sp.status)) params.set("status", sp.status);
  if (sp.page && /^\d+$/.test(sp.page)) params.set("page", sp.page);
  const res = await userApi<{ data: OrderRow[]; pagination: { page: number; totalPages: number; total: number } }>(`/admin/orders?${params.toString()}`);
  const canReconcile = hasPermission(session.user.role, { payment: ["reconcile"] });

  return (
    <div className="grid gap-6">
      <AdminHeading title="Orders & payments" description={`${res.pagination.total} orders. Amounts in KES; fees as reported by Paystack.`} />
      <FilterForm action="/admin/orders" q={sp.q} status={sp.status} statuses={STATUSES} placeholder="Search email, reference or item" />
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Item</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
              {canReconcile && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {res.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No orders found.</TableCell>
              </TableRow>
            )}
            {res.data.map((o) => (
              <TableRow key={o.id}>
                <TableCell className="whitespace-nowrap">{dateTime.format(new Date(o.paidAt ?? o.createdAt))}</TableCell>
                <TableCell>
                  <div>{o.user.name}</div>
                  <div className="text-xs text-muted-foreground">{o.user.email}</div>
                </TableCell>
                <TableCell className="max-w-64">{o.items.map((i) => i.description).join(", ")}</TableCell>
                <TableCell>
                  <div className="font-mono text-xs">{o.payment?.reference ?? "—"}</div>
                  <div className="text-xs text-muted-foreground">
                    {o.payment?.channel ?? ""}
                    {o.payment?.feesCents ? ` · fee ${kes(o.payment.feesCents)}` : ""}
                    {o.payment?.failureReason ? ` · ${o.payment.failureReason}` : ""}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{kes(o.totalCents)}</TableCell>
                <TableCell>
                  <Badge variant={VARIANT[o.status]}>{o.status.toLowerCase()}</Badge>
                </TableCell>
                {canReconcile && (
                  <TableCell>{o.payment && o.status !== "PAID" && <ReconcileButton reference={o.payment.reference} />}</TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Pager base="/admin/orders" page={res.pagination.page} totalPages={res.pagination.totalPages} params={{ q: sp.q, status: sp.status }} />
    </div>
  );
}
