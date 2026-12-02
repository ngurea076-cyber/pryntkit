import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import { BarChart, ShareBar } from "@/components/admin/bar-chart";
import { kes, nairobiDate } from "@/components/admin/admin-format";
import { api, apiUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Spinner } from "@/components/ui";
import { AdminHeading, errorText } from "./shared";

interface Report {
  range: { from: string; to: string; days: number; timezone: string };
  summary: {
    revenueCents: number; grossCents: number; discountCents: number; feesCents: number; netAfterFeesCents: number;
    paidOrders: number; averageOrderCents: number; unpaidCheckouts: number; newUsers: number; designsCreated: number;
  };
  series: { day: string; revenueCents: number; orders: number; newUsers: number; designs: number }[];
  byCategory: { category: string; revenueCents: number; units: number }[];
  byChannel: { channel: string; revenueCents: number; orders: number }[];
  byKind: { kind: string; revenueCents: number; orders: number }[];
  campaigns: { id: string; name: string; code: string | null; redemptions: number; discountCents: number; revenueCents: number }[];
  topCustomers: { name: string; email: string; orders: number; spentCents: number }[];
  templates: { title: string; slug: string; access: string; viewsAllTime: number; designsInRange: number; purchasesInRange: number; revenueCents: number }[];
}

const CHANNEL: Record<string, string> = { mobile_money: "M-Pesa", card: "Card", bank: "Bank", bank_transfer: "Bank transfer", unknown: "Unknown" };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Sales and engagement reports with daily charts and CSV exports (port of the old admin/reports). */
export function AdminReports() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const query = new URLSearchParams();
  if (DATE.test(sp.get("from") ?? "")) query.set("from", sp.get("from")!);
  if (DATE.test(sp.get("to") ?? "")) query.set("to", sp.get("to")!);
  const qs = query.toString();

  useEffect(() => {
    setR(null);
    api.get<Report>(`/admin/reports?${qs}`).then(setR, (e) => setError(errorText(e)));
  }, [qs]);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!r) return <Spinner />;
  const s = r.summary;
  const canExportOrders = !!user && can(user.roles, "customer", "export");
  const today = new Date();
  const preset = (days: number) => `/admin/reports?from=${nairobiDate(new Date(today.getTime() - (days - 1) * 86_400_000))}&to=${nairobiDate(today)}`;
  const exportHref = (type: string) => apiUrl(`/admin/reports/export?type=${type}&from=${r.range.from}&to=${r.range.to}`);
  const conversion = s.designsCreated > 0 ? Math.round((s.paidOrders / s.designsCreated) * 1000) / 10 : 0;

  const tiles = [
    { label: "Revenue", value: kes(s.revenueCents), note: `${kes(s.grossCents)} before discounts` },
    { label: "Paid orders", value: s.paidOrders.toLocaleString("en-KE"), note: `${s.unpaidCheckouts} unpaid / failed checkouts` },
    { label: "Average order", value: kes(s.averageOrderCents) },
    { label: "Discounts given", value: kes(s.discountCents) },
    { label: "Paystack fees", value: kes(s.feesCents), note: `${kes(s.netAfterFeesCents)} after fees` },
    { label: "New customers", value: s.newUsers.toLocaleString("en-KE") },
    { label: "Designs created", value: s.designsCreated.toLocaleString("en-KE") },
    { label: "Orders per design", value: `${conversion}%`, note: "paid orders ÷ designs created" },
  ];
  const maxCat = Math.max(0, ...r.byCategory.map((c) => c.revenueCents));
  const maxChan = Math.max(0, ...r.byChannel.map((c) => c.revenueCents));
  const input = "h-10 rounded-md bg-secondary px-3 text-sm text-foreground";

  return (
    <div className="grid gap-8">
      <AdminHeading title="Reports" description={`${r.range.from} to ${r.range.to} (${r.range.days} days, Nairobi time). Revenue counts verified payments only.`} />

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setSp({ from: String(f.get("from")), to: String(f.get("to")) });
        }}
      >
        <label className="grid gap-1 text-xs text-muted-foreground">From<input type="date" name="from" defaultValue={r.range.from} className={input} /></label>
        <label className="grid gap-1 text-xs text-muted-foreground">To<input type="date" name="to" defaultValue={r.range.to} className={input} /></label>
        <button type="submit" className="h-10 rounded-md bg-ink px-5 text-sm font-medium text-ink-foreground">Apply</button>
        <div className="flex gap-3 text-sm">
          {[7, 30, 90, 365].map((d) => (
            <Link key={d} to={preset(d)} className="underline underline-offset-4">{d === 365 ? "12 months" : `${d} days`}</Link>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-3 text-sm">
          <a href={exportHref("daily")} className="underline underline-offset-4">Daily CSV</a>
          <a href={exportHref("templates")} className="underline underline-offset-4">Templates CSV</a>
          {canExportOrders && <a href={exportHref("orders")} className="underline underline-offset-4">Orders CSV</a>}
        </div>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="grid gap-1 rounded-md border p-4">
            <span className="text-sm text-muted-foreground">{t.label}</span>
            <span className="text-2xl font-medium tabular-nums">{t.value}</span>
            {t.note && <span className="text-xs text-muted-foreground">{t.note}</span>}
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <BarChart title="Revenue (KES)" data={r.series.map((d) => ({ label: d.day, value: d.revenueCents / 100 }))} unit="kes" />
        <BarChart title="Paid orders" data={r.series.map((d) => ({ label: d.day, value: d.orders }))} unit="count" />
        <BarChart title="New customers" data={r.series.map((d) => ({ label: d.day, value: d.newUsers }))} unit="count" />
        <BarChart title="Designs created" data={r.series.map((d) => ({ label: d.day, value: d.designs }))} unit="count" />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="grid gap-3">
          <h2 className="text-lg font-medium">Revenue by category</h2>
          {r.byCategory.length === 0 ? <p className="text-sm text-muted-foreground">No sales in this period.</p> : (
            <ul className="grid gap-3">
              {r.byCategory.map((c) => (
                <li key={c.category} className="grid gap-1 text-sm">
                  <div className="flex justify-between"><span>{c.category} <span className="text-muted-foreground">· {c.units} sold</span></span><span className="tabular-nums">{kes(c.revenueCents)}</span></div>
                  <ShareBar value={c.revenueCents} max={maxCat} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="grid gap-3">
          <h2 className="text-lg font-medium">Payment methods</h2>
          {r.byChannel.length === 0 ? <p className="text-sm text-muted-foreground">No payments in this period.</p> : (
            <ul className="grid gap-3">
              {r.byChannel.map((c) => (
                <li key={c.channel} className="grid gap-1 text-sm">
                  <div className="flex justify-between"><span>{CHANNEL[c.channel] ?? c.channel} <span className="text-muted-foreground">· {c.orders} payments</span></span><span className="tabular-nums">{kes(c.revenueCents)}</span></div>
                  <ShareBar value={c.revenueCents} max={maxChan} />
                </li>
              ))}
            </ul>
          )}
          {r.byKind.length > 0 && (
            <p className="text-xs text-muted-foreground">{r.byKind.map((k) => `${k.kind === "BUNDLE" ? "Bundles" : k.kind === "CAMPAIGN_CAPACITY" ? "Event capacity" : "Single templates"}: ${kes(k.revenueCents)} (${k.orders})`).join(" · ")}</p>
          )}
        </section>
      </div>

      <section className="grid gap-3">
        <h2 className="text-lg font-medium">Template performance</h2>
        <p className="text-xs text-muted-foreground">Designs and purchases are for this period; views are all-time totals.</p>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Template</TableHead><TableHead className="text-right">Views</TableHead><TableHead className="text-right">Designs</TableHead>
                <TableHead className="text-right">Purchases</TableHead><TableHead className="text-right">Revenue</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.templates.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No activity in this period.</TableCell></TableRow>}
              {r.templates.map((t) => (
                <TableRow key={t.slug}>
                  <TableCell><Link to={`/templates/${t.slug}`} className="hover:underline">{t.title}</Link> <span className="text-xs text-muted-foreground">{t.access.toLowerCase()}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{t.viewsAllTime}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.designsInRange}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.purchasesInRange}</TableCell>
                  <TableCell className="text-right tabular-nums">{kes(t.revenueCents)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="grid gap-3">
          <h2 className="text-lg font-medium">Promotions</h2>
          {r.campaigns.length === 0 ? <p className="text-sm text-muted-foreground">No promotions used in this period.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Offer</TableHead><TableHead className="text-right">Uses</TableHead><TableHead className="text-right">Discount</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader>
              <TableBody>
                {r.campaigns.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{c.name} {c.code && <span className="font-mono text-xs text-muted-foreground">{c.code}</span>}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.redemptions}</TableCell>
                    <TableCell className="text-right tabular-nums">{kes(c.discountCents)}</TableCell>
                    <TableCell className="text-right tabular-nums">{kes(c.revenueCents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
        <section className="grid gap-3">
          <h2 className="text-lg font-medium">Top customers</h2>
          {r.topCustomers.length === 0 ? <p className="text-sm text-muted-foreground">No customers in this period.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead className="text-right">Orders</TableHead><TableHead className="text-right">Spent</TableHead></TableRow></TableHeader>
              <TableBody>
                {r.topCustomers.map((c) => (
                  <TableRow key={c.email}>
                    <TableCell>{c.name}<div className="text-xs text-muted-foreground">{c.email}</div></TableCell>
                    <TableCell className="text-right tabular-nums">{c.orders}</TableCell>
                    <TableCell className="text-right tabular-nums">{kes(c.spentCents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </div>
    </div>
  );
}
