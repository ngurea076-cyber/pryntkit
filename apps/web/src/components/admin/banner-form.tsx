"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@pryntkit/ui/components/dialog";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export interface AdminBanner {
  id: string;
  placement: "ANNOUNCEMENT_BAR" | "HOME_PROMO" | "TEMPLATES_TOP";
  title: string;
  body: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  backgroundColor: string;
  textColor: string;
  imageUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  sortOrder: number;
}

/** <input type="datetime-local"> works in local time; the API stores UTC. */
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

export function BannerForm({ banner }: { banner?: AdminBanner }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const init = () => ({
    placement: banner?.placement ?? "ANNOUNCEMENT_BAR",
    title: banner?.title ?? "",
    body: banner?.body ?? "",
    ctaLabel: banner?.ctaLabel ?? "",
    ctaHref: banner?.ctaHref ?? "",
    backgroundColor: banner?.backgroundColor ?? "#0b4fd9",
    textColor: banner?.textColor ?? "#ffffff",
    imageUrl: banner?.imageUrl ?? "",
    startsAt: toLocal(banner?.startsAt ?? null),
    endsAt: toLocal(banner?.endsAt ?? null),
    isActive: banner?.isActive ?? true,
    sortOrder: String(banner?.sortOrder ?? 0),
  });
  const [f, setF] = useState(init);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  const save = () =>
    startTransition(async () => {
      setError(null);
      try {
        const body = JSON.stringify({
          placement: f.placement,
          title: f.title,
          body: f.body || null,
          ctaLabel: f.ctaLabel || null,
          ctaHref: f.ctaHref || null,
          backgroundColor: f.backgroundColor,
          textColor: f.textColor,
          imageUrl: f.imageUrl || null,
          startsAt: fromLocal(f.startsAt),
          endsAt: fromLocal(f.endsAt),
          isActive: f.isActive,
          sortOrder: Number(f.sortOrder) || 0,
        });
        if (banner) await apiFetch(`/admin/banners/${banner.id}`, { method: "PATCH", body });
        else await apiFetch("/admin/banners", { method: "POST", body });
        setOpen(false);
        router.refresh();
      } catch (e) {
        setError(e instanceof ApiError && e.issues?.length ? e.issues.map((i) => i.message).join(". ") : (e as Error).message);
      }
    });

  const remove = () =>
    startTransition(async () => {
      if (!banner || !confirm(`Delete the banner "${banner.title}"?`)) return;
      try {
        await apiFetch(`/admin/banners/${banner.id}`, { method: "DELETE" });
        setOpen(false);
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setF(init()); setError(null); } }}>
      <DialogTrigger asChild>
        <Button size={banner ? "sm" : "default"} variant={banner ? "secondary" : "default"}>{banner ? "Edit" : "New banner"}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{banner ? "Edit banner" : "New banner"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          {/* Live preview */}
          <div className="rounded-md px-4 py-3 text-center text-sm" style={{ backgroundColor: f.backgroundColor, color: f.textColor }}>
            <span className="font-medium">{f.title || "Banner title"}</span>
            {f.body && <span className="ml-2 opacity-85">{f.body}</span>}
            {f.ctaLabel && <span className="ml-2 underline">{f.ctaLabel}</span>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="bn-place">Where</Label>
            <select id="bn-place" className="h-10 rounded-md bg-secondary px-3 text-sm" value={f.placement} onChange={(e) => set("placement", e.target.value as typeof f.placement)}>
              <option value="ANNOUNCEMENT_BAR">Announcement bar (top of every page)</option>
              <option value="HOME_PROMO">Homepage promo panel</option>
              <option value="TEMPLATES_TOP">Above template listings</option>
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="bn-title">Title</Label>
            <Input id="bn-title" value={f.title} maxLength={120} onChange={(e) => set("title", e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="bn-body">Text (optional)</Label>
            <Textarea id="bn-body" rows={2} value={f.body} maxLength={300} onChange={(e) => set("body", e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="bn-cta">Button label</Label>
              <Input id="bn-cta" value={f.ctaLabel} maxLength={40} placeholder="Shop now" onChange={(e) => set("ctaLabel", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bn-href">Button link</Label>
              <Input id="bn-href" value={f.ctaHref} placeholder="/offers" onChange={(e) => set("ctaHref", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bn-bg">Background</Label>
              <div className="flex gap-2">
                <input type="color" aria-label="Background colour picker" value={f.backgroundColor} onChange={(e) => set("backgroundColor", e.target.value)} className="h-10 w-12 rounded" />
                <Input id="bn-bg" value={f.backgroundColor} maxLength={7} onChange={(e) => set("backgroundColor", e.target.value)} className="font-mono" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bn-fg">Text colour</Label>
              <div className="flex gap-2">
                <input type="color" aria-label="Text colour picker" value={f.textColor} onChange={(e) => set("textColor", e.target.value)} className="h-10 w-12 rounded" />
                <Input id="bn-fg" value={f.textColor} maxLength={7} onChange={(e) => set("textColor", e.target.value)} className="font-mono" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bn-start">Starts (optional)</Label>
              <Input id="bn-start" type="datetime-local" value={f.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bn-end">Ends (optional)</Label>
              <Input id="bn-end" type="datetime-local" value={f.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
            </div>
          </div>
          {f.placement === "HOME_PROMO" && (
            <div className="grid gap-2">
              <Label htmlFor="bn-img">Image (optional)</Label>
              <Input id="bn-img" value={f.imageUrl} placeholder="/previews/garden-wedding-invitation.svg or https://…" onChange={(e) => set("imageUrl", e.target.value)} />
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            <Label className="font-normal">
              <Checkbox checked={f.isActive} onCheckedChange={(v) => set("isActive", v === true)} /> Show on the website
            </Label>
            <div className="flex items-center gap-2">
              <Label htmlFor="bn-order" className="text-xs text-muted-foreground">Order</Label>
              <Input id="bn-order" type="number" min={0} className="w-20" value={f.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
            </div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="sm:justify-between">
          {banner ? <Button variant="ghost" className="text-destructive" onClick={remove} loading={pending}>Delete</Button> : <span />}
          <div className="flex gap-2">
            <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
            <Button loading={pending} disabled={f.title.trim().length < 2} onClick={save}>Save banner</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
