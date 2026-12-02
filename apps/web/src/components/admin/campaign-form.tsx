"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@pryntkit/ui/components/dialog";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export interface AdminCampaign {
  id: string;
  name: string;
  description: string | null;
  code: string | null;
  type: "PERCENT" | "FIXED";
  value: number;
  scope: "ALL" | "TEMPLATES" | "CATEGORIES" | "BUNDLES";
  templateIds: string[];
  categoryIds: string[];
  bundleIds: string[];
  minSubtotalCents: number;
  startsAt: string;
  endsAt: string | null;
  maxRedemptions: number | null;
  perCustomerLimit: number;
  budgetCents: number | null;
  firstPurchaseOnly: boolean;
  showOnSite: boolean;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ENDED";
}

interface Options {
  templates: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  bundles: { id: string; name: string }[];
}

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);
const sel = "h-10 w-full rounded-md bg-secondary px-3 text-sm";

export function CampaignForm({ options, campaign }: { options: Options; campaign?: AdminCampaign }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const init = () => ({
    name: campaign?.name ?? "",
    description: campaign?.description ?? "",
    mode: campaign ? (campaign.code ? "code" : "auto") : "code",
    code: campaign?.code ?? "",
    type: campaign?.type ?? "PERCENT",
    value: campaign ? String(campaign.type === "FIXED" ? campaign.value / 100 : campaign.value) : "10",
    scope: campaign?.scope ?? "ALL",
    targets: new Set([...(campaign?.templateIds ?? []), ...(campaign?.categoryIds ?? []), ...(campaign?.bundleIds ?? [])]),
    minKes: campaign ? String(campaign.minSubtotalCents / 100) : "0",
    startsAt: toLocal(campaign?.startsAt ?? new Date().toISOString()),
    endsAt: toLocal(campaign?.endsAt ?? null),
    maxRedemptions: campaign?.maxRedemptions ? String(campaign.maxRedemptions) : "",
    perCustomerLimit: String(campaign?.perCustomerLimit ?? 1),
    budgetKes: campaign?.budgetCents ? String(campaign.budgetCents / 100) : "",
    firstPurchaseOnly: campaign?.firstPurchaseOnly ?? false,
    showOnSite: campaign?.showOnSite ?? true,
    status: campaign?.status ?? "ACTIVE",
  });
  const [f, setF] = useState(init);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  const targetList = f.scope === "TEMPLATES" ? options.templates : f.scope === "CATEGORIES" ? options.categories : f.scope === "BUNDLES" ? options.bundles : [];

  const save = (statusOverride?: AdminCampaign["status"]) =>
    startTransition(async () => {
      setError(null);
      try {
        const ids = [...f.targets].filter((id) => targetList.some((t) => t.id === id));
        const body = JSON.stringify({
          name: f.name,
          description: f.description || null,
          code: f.mode === "code" ? f.code : null,
          type: f.type,
          value: f.type === "FIXED" ? Math.round(Number(f.value) * 100) : Math.round(Number(f.value)),
          scope: f.scope,
          templateIds: f.scope === "TEMPLATES" ? ids : [],
          categoryIds: f.scope === "CATEGORIES" ? ids : [],
          bundleIds: f.scope === "BUNDLES" ? ids : [],
          minSubtotalCents: Math.round(Number(f.minKes || 0) * 100),
          startsAt: fromLocal(f.startsAt),
          endsAt: fromLocal(f.endsAt),
          maxRedemptions: f.maxRedemptions ? Number(f.maxRedemptions) : null,
          perCustomerLimit: Number(f.perCustomerLimit) || 1,
          budgetCents: f.budgetKes ? Math.round(Number(f.budgetKes) * 100) : null,
          firstPurchaseOnly: f.firstPurchaseOnly,
          showOnSite: f.showOnSite,
          status: statusOverride ?? f.status,
        });
        if (campaign) await apiFetch(`/admin/campaigns/${campaign.id}`, { method: "PATCH", body });
        else await apiFetch("/admin/campaigns", { method: "POST", body });
        setOpen(false);
        router.refresh();
      } catch (e) {
        setError(e instanceof ApiError && e.issues?.length ? e.issues.map((i) => i.message).join(". ") : (e as Error).message);
      }
    });

  return (
    <div className="flex justify-end gap-2">
      {campaign && (campaign.status === "ACTIVE" || campaign.status === "PAUSED") && (
        <Button size="sm" variant="ghost" loading={pending} onClick={() => save(campaign.status === "ACTIVE" ? "PAUSED" : "ACTIVE")}>
          {campaign.status === "ACTIVE" ? "Pause" : "Resume"}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setF(init()); setError(null); } }}>
        <DialogTrigger asChild>
          <Button size={campaign ? "sm" : "default"} variant={campaign ? "secondary" : "default"}>{campaign ? "Edit" : "New promotion"}</Button>
        </DialogTrigger>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{campaign ? `Edit ${campaign.name}` : "New promotion"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="cp-name">Name</Label>
                <Input id="cp-name" value={f.name} maxLength={100} placeholder="December wedding sale" onChange={(e) => set("name", e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cp-mode">How customers get it</Label>
                <select id="cp-mode" className={sel} value={f.mode} onChange={(e) => set("mode", e.target.value)}>
                  <option value="code">Coupon code</option>
                  <option value="auto">Automatic offer (no code)</option>
                </select>
              </div>
            </div>
            {f.mode === "code" && (
              <div className="grid gap-2">
                <Label htmlFor="cp-code">Coupon code</Label>
                <Input id="cp-code" value={f.code} maxLength={30} placeholder="KARIBU20" className="font-mono" onChange={(e) => set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))} />
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="cp-desc">Description (shown on the Offers page)</Label>
              <Textarea id="cp-desc" rows={2} maxLength={300} value={f.description} onChange={(e) => set("description", e.target.value)} />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="cp-type">Discount type</Label>
                <select id="cp-type" className={sel} value={f.type} onChange={(e) => set("type", e.target.value as typeof f.type)}>
                  <option value="PERCENT">Percentage</option>
                  <option value="FIXED">Fixed amount (KES)</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cp-value">{f.type === "PERCENT" ? "Percent off (1–90)" : "KES off"}</Label>
                <Input id="cp-value" type="number" min={1} max={f.type === "PERCENT" ? 90 : undefined} value={f.value} onChange={(e) => set("value", e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cp-min">Minimum price (KES)</Label>
                <Input id="cp-min" type="number" min={0} value={f.minKes} onChange={(e) => set("minKes", e.target.value)} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cp-scope">Applies to</Label>
              <select id="cp-scope" className={sel} value={f.scope} onChange={(e) => set("scope", e.target.value as typeof f.scope)}>
                <option value="ALL">All premium templates and bundles</option>
                <option value="TEMPLATES">Selected templates</option>
                <option value="CATEGORIES">Selected categories</option>
                <option value="BUNDLES">Bundles (selected, or all if none chosen)</option>
              </select>
              {targetList.length > 0 && (
                <div className="grid max-h-40 gap-2 overflow-y-auto rounded-md border p-3">
                  {targetList.map((t) => (
                    <Label key={t.id} className="font-normal">
                      <Checkbox
                        checked={f.targets.has(t.id)}
                        onCheckedChange={(v) => {
                          const next = new Set(f.targets);
                          if (v === true) next.add(t.id);
                          else next.delete(t.id);
                          set("targets", next);
                        }}
                      />
                      {t.name}
                    </Label>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="cp-start">Starts</Label>
                <Input id="cp-start" type="datetime-local" value={f.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cp-end">Ends (optional)</Label>
                <Input id="cp-end" type="datetime-local" value={f.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cp-max">Total uses (optional)</Label>
                <Input id="cp-max" type="number" min={1} value={f.maxRedemptions} onChange={(e) => set("maxRedemptions", e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cp-per">Uses per customer</Label>
                <Input id="cp-per" type="number" min={1} max={100} value={f.perCustomerLimit} onChange={(e) => set("perCustomerLimit", e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cp-budget">Budget in KES (optional)</Label>
                <Input id="cp-budget" type="number" min={1} value={f.budgetKes} onChange={(e) => set("budgetKes", e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cp-status">Status</Label>
                <select id="cp-status" className={sel} value={f.status} onChange={(e) => set("status", e.target.value as typeof f.status)}>
                  <option value="ACTIVE">Active</option>
                  <option value="DRAFT">Draft</option>
                  <option value="PAUSED">Paused</option>
                  <option value="ENDED">Ended</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-6">
              <Label className="font-normal">
                <Checkbox checked={f.firstPurchaseOnly} onCheckedChange={(v) => set("firstPurchaseOnly", v === true)} /> First purchase only
              </Label>
              {f.mode === "auto" && (
                <Label className="font-normal">
                  <Checkbox checked={f.showOnSite} onCheckedChange={(v) => set("showOnSite", v === true)} /> List on the Offers page
                </Label>
              )}
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
            <Button loading={pending} disabled={f.name.trim().length < 3 || (f.mode === "code" && f.code.length < 3)} onClick={() => save()}>
              Save promotion
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
