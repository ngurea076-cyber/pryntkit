import { useCallback, useEffect, useState } from "react";
import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import { type AdminCampaign, CampaignForm } from "@/components/admin/campaign-form";
import { dateTime, kes } from "@/components/admin/admin-format";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Spinner } from "@/components/ui";
import { AdminHeading, errorText } from "./shared";

type Row = AdminCampaign & { label: string; redemptions: number; discountGivenCents: number };
type Named = { id: string; name?: string; title?: string };
const list = (r: unknown): Named[] => (Array.isArray(r) ? r : ((r as { data?: Named[] })?.data ?? []));

/** Promotions & offers: automatic offers and coupon codes (port of the old admin/promotions). */
export function AdminPromotions() {
  const { user } = useAuth();
  const canManage = !!user && can(user.roles, "campaign", "manage");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState({ templates: [] as { id: string; name: string }[], categories: [] as { id: string; name: string }[], bundles: [] as { id: string; name: string }[] });

  const load = useCallback(() => {
    api.get<{ data: Row[] }>("/admin/campaigns").then((r) => setRows(r.data), (e) => setError(errorText(e)));
  }, []);
  useEffect(() => {
    load();
    Promise.all([
      api.get<unknown>("/admin/templates?status=PUBLISHED&perPage=50").catch(() => []),
      api.get<unknown>("/admin/categories").catch(() => []),
      api.get<unknown>("/admin/bundles").catch(() => []),
    ]).then(([t, c, b]) =>
      setOptions({
        templates: list(t).map((x) => ({ id: x.id, name: x.title ?? x.name ?? "" })),
        categories: list(c).map((x) => ({ id: x.id, name: x.name ?? x.title ?? "" })),
        bundles: list(b).map((x) => ({ id: x.id, name: x.title ?? x.name ?? "" })),
      }),
    );
  }, [load]);

  return (
    <div className="grid gap-6">
      <AdminHeading
        title="Promotions & offers"
        description="Automatic offers apply at checkout without a code; coupons need the code. One promotion per purchase, and a sale never drops below the minimum charge."
        action={canManage ? <CampaignForm options={options} onSaved={load} /> : undefined}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!rows ? <Spinner /> : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Offer</TableHead><TableHead>Discount</TableHead><TableHead>Dates</TableHead>
                <TableHead className="text-right">Used</TableHead><TableHead className="text-right">Given</TableHead><TableHead>Status</TableHead>
                {canManage && <TableHead />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No promotions yet.</TableCell></TableRow>}
              {rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="font-medium">{c.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.code ? <span className="font-mono">Code {c.code}</span> : "Automatic offer"} · {c.scope.toLowerCase()}{c.firstPurchaseOnly && " · first purchase"}
                    </div>
                  </TableCell>
                  <TableCell>{c.label}</TableCell>
                  <TableCell className="text-xs whitespace-nowrap">
                    {dateTime.format(new Date(c.startsAt))}<br />{c.endsAt ? `→ ${dateTime.format(new Date(c.endsAt))}` : "no end date"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{c.redemptions}{c.maxRedemptions ? ` / ${c.maxRedemptions}` : ""}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kes(c.discountGivenCents)}{c.budgetCents ? <div className="text-xs text-muted-foreground">of {kes(c.budgetCents)}</div> : null}
                  </TableCell>
                  <TableCell><Badge variant={c.status === "ACTIVE" ? "success" : c.status === "DRAFT" ? "outline" : "secondary"}>{c.status.toLowerCase()}</Badge></TableCell>
                  {canManage && <TableCell className="text-right"><CampaignForm options={options} campaign={c} onSaved={load} /></TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
