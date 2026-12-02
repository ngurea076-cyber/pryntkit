import { hasPermission } from "@pryntkit/auth/permissions";
import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import type { Metadata } from "next";
import { AdminHeading, dateTime, kes } from "@/components/admin/admin-ui";
import { CampaignForm, type AdminCampaign } from "@/components/admin/campaign-form";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Promotions & offers" };

export default async function AdminPromotionsPage() {
  const session = await requireStaff("/admin/promotions", { campaign: ["read"] });
  const canManage = hasPermission(session.user.role, { campaign: ["manage"] });
  const [campaigns, templates, bundles] = await Promise.all([
    userApi<{ data: (AdminCampaign & { label: string; redemptions: number; discountGivenCents: number })[] }>("/admin/campaigns"),
    userApi<{ data: { id: string; title: string }[]; categories: { id: string; name: string }[] }>("/admin/templates?status=PUBLISHED").catch(() => ({ data: [], categories: [] })),
    userApi<{ data: { id: string; title: string }[] }>("/admin/bundles").catch(() => ({ data: [] })),
  ]);
  const options = {
    templates: templates.data.map((t) => ({ id: t.id, name: t.title })),
    categories: templates.categories,
    bundles: bundles.data.map((b) => ({ id: b.id, name: b.title })),
  };

  return (
    <div className="grid gap-6">
      <AdminHeading
        title="Promotions & offers"
        description="Automatic offers apply at checkout without a code; coupons need the code. One promotion per purchase, and a sale never drops below the minimum charge."
      >
        {canManage && <CampaignForm options={options} />}
      </AdminHeading>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Offer</TableHead>
              <TableHead>Discount</TableHead>
              <TableHead>Dates</TableHead>
              <TableHead className="text-right">Used</TableHead>
              <TableHead className="text-right">Given</TableHead>
              <TableHead>Status</TableHead>
              {canManage && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {campaigns.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No promotions yet.</TableCell>
              </TableRow>
            )}
            {campaigns.data.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <div className="font-medium">{c.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {c.code ? <span className="font-mono">Code {c.code}</span> : "Automatic offer"} · {c.scope.toLowerCase()}
                    {c.firstPurchaseOnly && " · first purchase"}
                  </div>
                </TableCell>
                <TableCell>{c.label}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">
                  {dateTime.format(new Date(c.startsAt))}
                  <br />
                  {c.endsAt ? `→ ${dateTime.format(new Date(c.endsAt))}` : "no end date"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {c.redemptions}
                  {c.maxRedemptions ? ` / ${c.maxRedemptions}` : ""}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {kes(c.discountGivenCents)}
                  {c.budgetCents ? <div className="text-xs text-muted-foreground">of {kes(c.budgetCents)}</div> : null}
                </TableCell>
                <TableCell>
                  <Badge variant={c.status === "ACTIVE" ? "success" : c.status === "DRAFT" ? "outline" : "secondary"}>{c.status.toLowerCase()}</Badge>
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <CampaignForm options={options} campaign={c} />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
