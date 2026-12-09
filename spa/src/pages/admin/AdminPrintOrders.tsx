import { Button } from "@pryntkit/ui/components/button";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { useCallback, useEffect, useState } from "react";
import { api, apiUrl, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { AdminHeading, errorText } from "./shared";

type Status = "REQUESTED" | "QUOTED" | "PAYMENT_PENDING" | "IN_PRODUCTION" | "READY_FOR_DELIVERY" | "COMPLETED" | "CANCELLED";
interface PrintOrder {
  id: string;
  reference: string;
  designTitle: string | null;
  printSize: string;
  quantity: number;
  instructions: string | null;
  status: Status;
  quoteCents: number | null;
  staffNote: string | null;
  createdAt: string;
  attachmentUrl: string | null;
  user: { name: string; email: string };
}

const statuses: Status[] = ["REQUESTED", "QUOTED", "PAYMENT_PENDING", "IN_PRODUCTION", "READY_FOR_DELIVERY", "COMPLETED", "CANCELLED"];
const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

export function AdminPrintOrders() {
  const { user } = useAuth();
  const canUpdate = !!user && can(user.roles, "printOrder", "update");
  const canQuote = !!user && can(user.roles, "printOrder", "quote");
  const [orders, setOrders] = useState<PrintOrder[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { status: Status; quote: string; note: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get<PrintOrder[]>("/admin/print-orders").then((rows) => {
      setOrders(rows);
      setDrafts(Object.fromEntries(rows.map((row) => [row.id, {
        status: row.status,
        quote: row.quoteCents === null ? "" : String(row.quoteCents / 100),
        note: row.staffNote ?? "",
      }])));
    }).catch((e) => setError(errorText(e)));
  }, []);

  useEffect(load, [load]);

  async function save(order: PrintOrder) {
    const draft = drafts[order.id];
    if (!draft) return;
    setSaving(order.id);
    setError(null);
    try {
      const body: Record<string, unknown> = { status: draft.status, staffNote: draft.note.trim() || null };
      if (canQuote) body.quoteCents = draft.quote.trim() ? Math.round(Number(draft.quote) * 100) : null;
      await api.patch(`/admin/print-orders/${order.id}`, body);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not update this print request.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="grid gap-6">
      <AdminHeading title="Print orders" description={orders ? `${orders.length} recent print requests` : undefined} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {orders === null ? <p className="text-sm text-muted-foreground">Loading…</p> : orders.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No print requests yet.</p>
      ) : (
        <ul className="grid gap-4">
          {orders.map((order) => {
            const draft = drafts[order.id];
            return (
              <li key={order.id} className="grid gap-4 rounded-2xl border bg-white p-5">
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">{order.designTitle || "Print request"} · {order.reference}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{order.user.name} · {order.user.email}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{order.printSize} · {order.quantity} copies · {dateFormat.format(new Date(order.createdAt))}</p>
                    {order.instructions && <p className="mt-2 whitespace-pre-wrap text-sm">{order.instructions}</p>}
                    {order.attachmentUrl && <a href={apiUrl(`/admin/print-orders/${order.id}/attachment`)} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-3 text-sm font-medium text-primary-text hover:underline"><img src={apiUrl(`/admin/print-orders/${order.id}/attachment`)} alt="Print request attachment" className="size-16 rounded-lg border object-cover" />View attached image</a>}
                  </div>
                  <span className="h-fit rounded-full bg-secondary px-3 py-1 text-xs font-semibold">{order.status.replaceAll("_", " ").toLowerCase()}</span>
                </div>
                {canUpdate && draft && (
                  <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
                    <label className="grid gap-1 text-xs font-medium">Progress status
                      <select value={draft.status} onChange={(event) => setDrafts((current) => ({ ...current, [order.id]: { ...draft, status: event.target.value as Status } }))} className="h-10 rounded-lg border bg-white px-3 text-sm font-normal">
                        {statuses.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ").toLowerCase()}</option>)}
                      </select>
                    </label>
                    {canQuote && <label className="grid gap-1 text-xs font-medium">Quote (KES)
                      <Input type="number" min="0" step="1" value={draft.quote} onChange={(event) => setDrafts((current) => ({ ...current, [order.id]: { ...draft, quote: event.target.value } }))} placeholder="Not quoted yet" />
                    </label>}
                    <label className="grid gap-1 text-xs font-medium sm:col-span-2">Update for customer
                      <Textarea rows={2} maxLength={2000} value={draft.note} onChange={(event) => setDrafts((current) => ({ ...current, [order.id]: { ...draft, note: event.target.value } }))} placeholder="Optional progress or delivery note" />
                    </label>
                    <Button type="button" loading={saving === order.id} onClick={() => void save(order)} className="sm:col-span-2 sm:justify-self-start">Save progress</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
