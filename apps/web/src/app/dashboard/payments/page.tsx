import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Payment history" };

interface OrderRow {
  id: string;
  status: "PENDING" | "PAID" | "FAILED" | "CANCELLED" | "REFUNDED";
  totalCents: number;
  currency: string;
  createdAt: string;
  paidAt: string | null;
  items: { description: string }[];
  payment: { reference: string; channel: string | null; status: string } | null;
}

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });
const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-KE", { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100);

const STATUS: Record<OrderRow["status"], { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  PAID: { label: "Paid", variant: "success" },
  PENDING: { label: "Awaiting payment", variant: "outline" },
  FAILED: { label: "Failed", variant: "destructive" },
  CANCELLED: { label: "Cancelled", variant: "secondary" },
  REFUNDED: { label: "Refunded", variant: "secondary" },
};

const CHANNEL: Record<string, string> = { mobile_money: "M-Pesa", card: "Card", bank: "Bank", bank_transfer: "Bank transfer" };

export default async function PaymentsPage() {
  const { data } = await userApi<{ data: OrderRow[] }>("/me/orders", { returnTo: "/dashboard/payments" });
  return (
    <>
      <PageHeading title="Payment history" description="Receipts for your template and bundle purchases." />
      {data.length === 0 ? (
        <EmptyState title="No payments yet" body="Your receipts will appear here after your first purchase." />
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="whitespace-nowrap">{dateFormat.format(new Date(o.paidAt ?? o.createdAt))}</TableCell>
                  <TableCell>{o.items.map((i) => i.description).join(", ")}</TableCell>
                  <TableCell>{o.payment?.channel ? (CHANNEL[o.payment.channel] ?? o.payment.channel) : "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{o.payment?.reference ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(o.totalCents, o.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS[o.status].variant}>{STATUS[o.status].label}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
