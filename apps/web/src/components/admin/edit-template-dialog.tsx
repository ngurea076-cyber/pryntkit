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
import { AiWrite } from "@/components/ai/ai-write";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { apiFetch } from "@/lib/api";
import { slugify, slugInput } from "@/lib/slug";
import { TemplateThumbnail } from "./template-thumbnail";

export interface AdminTemplate {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  access: "FREE" | "PREMIUM";
  priceCents: number;
  isFeatured: boolean;
  featuredRank: number | null;
  isPrivate: boolean;
  previewUrl: string;
  thumbnailUrl: string | null;
  sizeLabel: string;
  tags: string[];
  categoryId: string;
  viewCount: number;
  _count: { designs: number; entitlements: number };
}

const selectClass = "h-10 w-full rounded-md bg-secondary px-3 text-sm";

export function EditTemplateDialog({ template: t, categories }: { template: AdminTemplate; categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => ({
    title: t.title,
    slug: t.slug,
    description: t.description,
    access: t.access,
    priceKes: String(t.priceCents / 100),
    status: t.status,
    isFeatured: t.isFeatured,
    featuredRank: t.featuredRank ? String(t.featuredRank) : "",
    isPrivate: t.isPrivate,
    categoryId: t.categoryId,
    tags: t.tags.join(", "),
  }));
  // The URL follows the title while it still matches it (SEO-friendly), until edited by hand.
  const [slugFollowsTitle, setSlugFollowsTitle] = useState(() => t.slug === slugify(t.title));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  function save() {
    setError(null);
    const price = Math.round(Number(form.priceKes) * 100);
    if (form.access === "PREMIUM" && !(price > 0)) return setError("Enter a price above 0 for premium templates.");
    startTransition(async () => {
      try {
        await apiFetch(`/admin/templates/${t.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: form.title,
            ...(form.slug !== t.slug ? { slug: slugify(form.slug) } : {}),
            description: form.description,
            access: form.access,
            priceCents: form.access === "FREE" ? 0 : price,
            status: form.status,
            isFeatured: form.isPrivate ? false : form.isFeatured,
            isPrivate: form.isPrivate,
            featuredRank: form.isFeatured && form.featuredRank ? Number(form.featuredRank) : null,
            categoryId: form.categoryId,
            tags: form.tags.split(",").map((s) => s.trim()).filter(Boolean),
          }),
        });
        setOpen(false);
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">Edit</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit {t.title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <TemplateThumbnail templateId={t.id} thumbnailUrl={t.thumbnailUrl} previewUrl={t.previewUrl} />
          <div className="grid gap-2">
            <Label htmlFor="t-title">Title</Label>
            <Input
              id="t-title"
              value={form.title}
              maxLength={120}
              onChange={(e) => {
                set("title", e.target.value);
                if (slugFollowsTitle) set("slug", slugify(e.target.value));
              }}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="t-slug">URL</Label>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              /templates/
              <Input
                id="t-slug"
                value={form.slug}
                maxLength={100}
                onChange={(e) => {
                  setSlugFollowsTitle(false);
                  set("slug", slugInput(e.target.value));
                }}
                onBlur={() => set("slug", slugify(form.slug))}
              />
              {form.slug !== slugify(form.title) && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSlugFollowsTitle(true);
                    set("slug", slugify(form.title));
                  }}
                >
                  Use title
                </Button>
              )}
            </div>
            {form.slug !== t.slug && (
              <p className="text-xs text-muted-foreground">
                The old address /templates/{t.slug} will permanently redirect here, so existing links and search results keep working.
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="t-desc">Description</Label>
            <Textarea id="t-desc" rows={3} value={form.description} maxLength={2000} onChange={(e) => set("description", e.target.value)} />
            <AiWrite
              context={{
                purpose: "description",
                templateTitle: form.title,
                category: categories.find((c) => c.id === form.categoryId)?.name,
                fieldLabel: "Template description",
                currentValue: form.description,
                maxLength: 320,
                maxLines: 3,
              }}
              onApply={(text) => set("description", text)}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="t-access">Access</Label>
              <select id="t-access" className={selectClass} value={form.access} onChange={(e) => set("access", e.target.value as typeof form.access)}>
                <option value="FREE">Free</option>
                <option value="PREMIUM">Premium</option>
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="t-price">Price (KES, 7-day access)</Label>
              <Input id="t-price" type="number" min={0} step={10} disabled={form.access === "FREE"} value={form.access === "FREE" ? "0" : form.priceKes} onChange={(e) => set("priceKes", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="t-status">Status</Label>
              <select id="t-status" className={selectClass} value={form.status} onChange={(e) => set("status", e.target.value as typeof form.status)}>
                <option value="PUBLISHED">Published</option>
                <option value="DRAFT">Draft</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="t-cat">Category</Label>
              <select id="t-cat" className={selectClass} value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
          <Label className="font-normal">
            <Checkbox checked={form.isPrivate} onCheckedChange={(v) => set("isPrivate", v === true)} />
            Private (invite only): hidden from the marketplace, shared by email from the Share button
          </Label>
          <div className={form.isPrivate ? "hidden" : "flex items-center gap-4"}>
            <Label className="font-normal">
              <Checkbox checked={form.isFeatured} onCheckedChange={(v) => set("isFeatured", v === true)} />
              Featured on the homepage
            </Label>
            {form.isFeatured && (
              <Input aria-label="Featured position" type="number" min={1} placeholder="Position" className="w-28" value={form.featuredRank} onChange={(e) => set("featuredRank", e.target.value)} />
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="t-tags">Tags (comma separated)</Label>
            <Input id="t-tags" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button loading={pending} onClick={save}>Save changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
