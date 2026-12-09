import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import { useEffect, useState } from "react";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { Button } from "@pryntkit/ui/components/button";
import { apiFetch } from "@/lib/api";
import { getOrders, type OrderRow } from "@/lib/dashboard";
import { paymentReconciliationPath } from "@/lib/payments";
import { Link } from "react-router-dom";
import { RowSkeletons } from "@/components/loading/skeletons";

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });
const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-KE", { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100);

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  PAID: { label: "Paid", variant: "success" },
  PENDING: { label: "Awaiting payment", variant: "outline" },
  FAILED: { label: "Failed", variant: "destructive" },
  CANCELLED: { label: "Cancelled", variant: "secondary" },
  REFUNDED: { label: "Refunded", variant: "secondary" },
};

export function Payments() {
  const [data, setData] = useState<OrderRow[] | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    getOrders().then(setData).catch(() => setData([]));
  }, []);

  const rows = data ?? [];

  async function checkPayment(order: OrderRow) {
    if (!order.paymentReference) return;
    setChecking(order.id);
    setMessage(null);
    try {
      const result = await apiFetch<{ status: string }>("/payments/verify", {
        method: "POST",
        body: JSON.stringify({ reference: order.paymentReference }),
      });
      setData(await getOrders());
      setMessage(result.status === "SUCCESS" ? "Payment confirmed. Your purchase is ready." : "Paystack has not confirmed this payment yet. Check again in a moment.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not check the payment yet.");
    } finally {
      setChecking(null);
    }
  }

  return (
    <>
      <PageHeading title="Payment history" description="Receipts for your template and bundle purchases." />
      {message && <p className="mb-4 text-sm text-muted-foreground" role="status">{message}</p>}
      {data === null ? (
        <RowSkeletons count={5} />
      ) : rows.length === 0 ? (
        <EmptyState title="No payments yet" body="Your receipts will appear here after your first purchase." />
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((o) => {
                const status = STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
                return (
                  <TableRow key={o.id}>
                    <TableCell className="whitespace-nowrap">{dateFormat.format(new Date(o.paidAt ?? o.createdAt))}</TableCell>
                    <TableCell>{o.kind === "BUNDLE" ? "Bundle" : "Template"}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(o.totalCents, o.currency)}</TableCell>
                    <TableCell>
                      <Badge variant={status.variant}>{status.label}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {o.paymentReference && o.status !== "PAID" && <div className="flex flex-wrap justify-end gap-2">
                        <Button size="sm" variant="outline" disabled={checking === o.id} onClick={() => void checkPayment(o)}>{checking === o.id ? "Checking…" : "Check payment"}</Button>
                        <Button size="sm" variant="ghost" asChild><Link to={paymentReconciliationPath({ reference: o.paymentReference, amountCents: o.totalCents, currency: o.currency, status: o.paymentStatus ?? o.status })}>Report payment</Link></Button>
                      </div>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
