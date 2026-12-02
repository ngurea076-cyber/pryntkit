"use client";

import { Button } from "@pryntkit/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pryntkit/ui/components/dialog";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { apiFetch } from "@/lib/api";

export interface AdminBundle {
  id: string;
  slug: string;
  title: string;
  description: string;
  priceCents: number;
  savingsCents: number;
  accessDays: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  templates: { id: string }[];
}

const kes = (cents: number) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(cents / 100);

export function BundleForm({ templates, bundle }: { templates: { id: string; title: string; priceCents: number }[]; bundle?: AdminBundle }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const initial = () => ({
    slug: bundle?.slug ?? "",
    title: bundle?.title ?? "",
    description: bundle?.description ?? "",
    priceKes: bundle ? String(bundle.priceCents / 100) : "",
    accessDays: String(bundle?.accessDays ?? 7),
    status: bundle?.status ?? "DRAFT",
    templateIds: new Set(bundle?.templates.map((t) => t.id) ?? []),
  });
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const combined = templates.filter((t) => form.templateIds.has(t.id)).reduce((s, t) => s + t.priceCents, 0);

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const body = {
          slug: form.slug.trim(),
          title: form.title.trim(),
          description: form.description.trim(),
          priceCents: Math.round(Number(form.priceKes) * 100),
          accessDays: Number(form.accessDays),
          status: form.status,
          templateIds: [...form.templateIds],
        };
        if (bundle) await apiFetch(`/admin/bundles/${bundle.id}`, { method: "PATCH", body: JSON.stringify(body) });
        else await apiFetch("/admin/bundles", { method: "POST", body: JSON.stringify(body) });
        setOpen(false);
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setForm(initial()); setError(null); } }}>
      <DialogTrigger asChild>
        <Button variant={bundle ? "secondary" : "default"} size={bundle ? "sm" : "default"}>{bundle ? "Edit" : "New bundle"}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{bundle ? `Edit ${bundle.title}` : "New bundle"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="b-title">Title</Label>
              <Input id="b-title" value={form.title} maxLength={100} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="b-slug">URL slug</Label>
              <Input id="b-slug" value={form.slug} placeholder="wedding-essentials" onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="b-desc">Description</Label>
            <Textarea id="b-desc" rows={3} value={form.description} maxLength={2000} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="b-price">Price (KES)</Label>
              <Input id="b-price" type="number" min={1} value={form.priceKes} onChange={(e) => setForm({ ...form, priceKes: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="b-days">Access days</Label>
              <Input id="b-days" type="number" min={1} max={365} value={form.accessDays} onChange={(e) => setForm({ ...form, accessDays: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="b-status">Status</Label>
              <select id="b-status" className="h-10 rounded-md bg-secondary px-3 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}>
                <option value="DRAFT">Draft</option>
                <option value="PUBLISHED">Published</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Templates (at least 2)</legend>
            <div className="grid max-h-56 gap-2 overflow-y-auto rounded-md border p-3">
              {templates.map((t) => (
                <Label key={t.id} className="font-normal">
                  <Checkbox
                    checked={form.templateIds.has(t.id)}
                    onCheckedChange={(v) => {
                      const next = new Set(form.templateIds);
                      if (v === true) next.add(t.id);
                      else next.delete(t.id);
                      setForm({ ...form, templateIds: next });
                    }}
                  />
                  {t.title} <span className="text-xs text-muted-foreground">{t.priceCents ? kes(t.priceCents) : "free"}</span>
                </Label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Bought separately: {kes(combined)}</p>
          </fieldset>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button loading={pending} onClick={save} disabled={form.templateIds.size < 2}>Save bundle</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
