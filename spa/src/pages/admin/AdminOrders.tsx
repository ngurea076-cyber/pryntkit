import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import { dateTime, kes } from "@/components/admin/admin-format";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Spinner } from "@/components/ui";
import { AdminHeading, errorText } from "./shared";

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
interface Res { data: OrderRow[]; pagination: { page: number; totalPages: number; total: number } }

const VARIANT = { PAID: "success", PENDING: "outline", FAILED: "destructive", CANCELLED: "secondary", REFUNDED: "secondary" } as const;
const STATUSES = ["PAID", "PENDING", "FAILED", "CANCELLED", "REFUNDED"].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() }));

/** Orders & payments (port of the old admin/orders). */
export function AdminOrders() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [res, setRes] = useState<Res | null>(null);
  const [error, setError] = useState<string | null>(null);
  const q = sp.get("q") ?? "";
  const status = STATUSES.some((s) => s.value === sp.get("status")) ? sp.get("status")! : "";
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const canReconcile = !!user && can(user.roles, "payment", "reconcile");

  const load = useCallback(() => {
    const params = new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), page: String(page) });
    api.get<Res>(`/admin/orders?${params}`).then(setRes, (e) => setError(errorText(e)));
  }, [q, status, page]);
  useEffect(load, [load]);

  const go = (next: Record<string, string>) => setSp(Object.fromEntries(Object.entries({ q, status, ...next }).filter(([, v]) => v)));

  return (
    <div className="grid gap-6">
      <AdminHeading title="Orders & payments" description={res ? `${res.pagination.total} orders. Amounts in KES; fees as reported by Paystack.` : undefined} />
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); go({ q: String(f.get("q")), status: String(f.get("status")), page: "" }); }}>
        <input name="q" defaultValue={q} placeholder="Search email, reference or item" maxLength={120} className="h-10 min-w-56 flex-1 rounded-md bg-secondary px-3 text-sm outline-none focus:bg-background focus:ring-1 focus:ring-ink/30" />
        <select name="status" defaultValue={status} className="h-10 rounded-md bg-secondary px-3 text-sm">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <button type="submit" className="h-10 rounded-md bg-ink px-5 text-sm font-medium text-ink-foreground">Filter</button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!res ? <Spinner /> : (
        <>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Item</TableHead><TableHead>Payment</TableHead>
                  <TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead>{canReconcile && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {res.data.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No orders found.</TableCell></TableRow>}
                {res.data.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="whitespace-nowrap">{dateTime.format(new Date(o.paidAt ?? o.createdAt))}</TableCell>
                    <TableCell><div>{o.user.name}</div><div className="text-xs text-muted-foreground">{o.user.email}</div></TableCell>
                    <TableCell className="max-w-64">{o.items.map((i) => i.description).join(", ")}</TableCell>
                    <TableCell>
                      <div className="font-mono text-xs">{o.payment?.reference ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {o.payment?.channel ?? ""}{o.payment?.feesCents ? ` · fee ${kes(o.payment.feesCents)}` : ""}{o.payment?.failureReason ? ` · ${o.payment.failureReason}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{kes(o.totalCents)}</TableCell>
                    <TableCell><Badge variant={VARIANT[o.status]}>{o.status.toLowerCase()}</Badge></TableCell>
                    {canReconcile && <TableCell>{o.payment && o.status !== "PAID" && <ReconcileButton reference={o.payment.reference} onDone={load} />}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {res.pagination.totalPages > 1 && (
            <nav className="flex items-center justify-end gap-3 text-sm" aria-label="Pagination">
              {page > 1 && <button type="button" onClick={() => go({ page: String(page - 1) })} className="underline underline-offset-4">Previous</button>}
              <span className="text-muted-foreground">Page {page} of {res.pagination.totalPages}</span>
              {page < res.pagination.totalPages && <button type="button" onClick={() => go({ page: String(page + 1) })} className="underline underline-offset-4">Next</button>}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

/** Re-checks a payment with Paystack (e.g. a missed webhook) and fulfils it if paid. */
function ReconcileButton({ reference, onDone }: { reference: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="grid gap-1">
      <button
        type="button"
        disabled={busy}
        className="text-xs font-medium underline underline-offset-4 disabled:opacity-60"
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const r = await api.post<{ status: string; paystackStatus: string | null }>(`/admin/payments/${encodeURIComponent(reference)}/reconcile`);
            setMsg(r.status === "SUCCESS" ? "Paid — access granted" : `Paystack: ${r.paystackStatus ?? "unknown"}`);
            onDone();
          } catch (e) {
            setMsg(errorText(e));
          }
          setBusy(false);
        }}
      >
        {busy ? "Checking…" : "Reconcile"}
      </button>
      {msg && <span className="max-w-40 text-xs text-muted-foreground">{msg}</span>}
    </div>
  );
}
