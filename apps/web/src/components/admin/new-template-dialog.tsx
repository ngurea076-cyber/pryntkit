"use client";

import { slugify, slugInput } from "@/lib/slug";
import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@pryntkit/ui/components/dialog";
import { Input } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { apiFetch } from "@/lib/api";

const SIZES = [
  ["A4", "A4 portrait (210 × 297 mm)"],
  ["A3", "A3 poster (297 × 420 mm)"],
  ["A5", "A5 flyer (148 × 210 mm)"],
  ["A2", "A2 poster (420 × 594 mm)"],
  ["A4_LANDSCAPE", "A4 landscape — certificates"],
  ["BUSINESS_CARD", "Business card (85 × 55 mm)"],
  ["INVITATION_5X7", "Invitation 5 × 7 in"],
  ["DL_FLYER", "DL flyer (99 × 210 mm)"],
  ["ROLLUP", "Roll-up banner (850 × 2000 mm)"],
  ["INSTAGRAM_POST", "Instagram post (1080 × 1080 px)"],
  ["INSTAGRAM_STORY", "Instagram story (1080 × 1920 px)"],
  ["FACEBOOK_POST", "Facebook post (1200 × 630 px)"],
] as const;


export function NewTemplateDialog({ categories }: { categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [size, setSize] = useState<string>("A4");
  const [pages, setPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>New template</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New template</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="nt-title">Title</Label>
            <Input id="nt-title" value={title} maxLength={120} onChange={(e) => { setTitle(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="nt-slug">URL</Label>
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              /templates/<Input id="nt-slug" value={slug} onChange={(e) => { setSlugTouched(true); setSlug(slugInput(e.target.value)); }} onBlur={() => setSlug(slugify(slug))} className="h-9" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="nt-size">Size</Label>
              <select id="nt-size" className="h-10 rounded-md bg-secondary px-3 text-sm" value={size} onChange={(e) => setSize(e.target.value)}>
                {SIZES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="nt-cat">Category</Label>
              <select id="nt-cat" className="h-10 rounded-md bg-secondary px-3 text-sm" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="nt-pages">Pages</Label>
            <select id="nt-pages" className="h-10 rounded-md bg-secondary px-3 text-sm" value={pages} onChange={(e) => setPages(Number(e.target.value))}>
              {[1, 2, 3, 4, 6, 8, 12, 16, 20, 24, 32].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1 page" : n === 2 ? "2 pages (front and back)" : `${n} pages`}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">For brochures, menus, programmes and booklets. You can add or remove pages in the builder later.</p>
          </div>
          <p className="text-xs text-muted-foreground">The template starts as a free draft. Set the price and publish when it&apos;s ready.</p>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
          <Button
            loading={pending}
            disabled={title.trim().length < 3 || slug.length < 3 || !categoryId}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                try {
                  const t = await apiFetch<{ id: string }>("/admin/templates", { method: "POST", body: JSON.stringify({ title: title.trim(), slug, categoryId, size, pages }) });
                  router.push(`/builder/${t.id}` as never);
                } catch (e) {
                  setError((e as Error).message);
                }
              })
            }
          >
            Create and open builder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
