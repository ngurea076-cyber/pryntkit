import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import { useEffect, useState } from "react";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { getOrders, type OrderRow } from "@/lib/dashboard";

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
  useEffect(() => {
    getOrders().then(setData).catch(() => setData([]));
  }, []);

  const rows = data ?? [];

  return (
    <>
      <PageHeading title="Payment history" description="Receipts for your template and bundle purchases." />
      {data === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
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
