"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@pryntkit/ui/components/dialog";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Badge, Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { slugify } from "./content-shared";

export interface AdminCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  templateCount: number;
}

/** Admin → Categories: list with add / edit / hide / delete. */
export function CategoriesManager({ categories, canEdit }: { categories: AdminCategory[]; canEdit: boolean }) {
  return (
    <div className="grid gap-4">
      {canEdit && (
        <div>
          <CategoryDialog />
        </div>
      )}
      <ul className="grid gap-2">
        {categories.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-medium">
                {c.name}
                {!c.isActive && <Badge variant="secondary">hidden</Badge>}
              </p>
              <p className="text-xs text-muted-foreground">
                /templates?category={c.slug} · {c.templateCount} {c.templateCount === 1 ? "template" : "templates"} · order {c.sortOrder}
              </p>
            </div>
            <div className="flex gap-2">
              <Link href={`/templates?category=${c.slug}` as never} target="_blank" className="inline-flex h-9 items-center rounded-full px-4 text-xs font-medium hover:bg-secondary">
                View
              </Link>
              {canEdit && <CategoryDialog category={c} />}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CategoryDialog({ category }: { category?: AdminCategory }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(() => ({
    name: category?.name ?? "",
    slug: category?.slug ?? "",
    description: category?.description ?? "",
    sortOrder: String(category?.sortOrder ?? 0),
    isActive: category?.isActive ?? true,
  }));
  const [followName, setFollowName] = useState(!category);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    const body = JSON.stringify({ name: f.name, slug: f.slug, description: f.description.trim() || null, sortOrder: Number(f.sortOrder) || 0, isActive: f.isActive });
    try {
      if (category) await apiFetch(`/admin/categories/${category.id}`, { method: "PATCH", body });
      else await apiFetch("/admin/categories", { method: "POST", body });
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!category || !window.confirm(`Delete the “${category.name}” category?`)) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/categories/${category.id}`, { method: "DELETE" });
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't delete");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {category ? (
          <Button size="sm" variant="secondary">
            Edit
          </Button>
        ) : (
          <Button>
            <Plus /> Add category
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{category ? `Edit “${category.name}”` : "Add category"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            Name
            <Input
              value={f.name}
              maxLength={60}
              onChange={(e) => setF((s) => ({ ...s, name: e.target.value, ...(followName ? { slug: slugify(e.target.value) } : {}) }))}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            URL
            <Input
              value={f.slug}
              maxLength={100}
              onChange={(e) => {
                setFollowName(false);
                setF((s) => ({ ...s, slug: slugify(e.target.value) }));
              }}
            />
            {category && f.slug !== category.slug && <span className="text-xs font-normal text-warning">Changing the URL breaks links already shared to this category.</span>}
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Description (optional)
            <Textarea rows={2} maxLength={300} value={f.description} onChange={(e) => setF((s) => ({ ...s, description: e.target.value }))} />
          </label>
          <div className="flex items-center gap-6">
            <label className="grid gap-1.5 text-sm font-medium">
              Order
              <Input type="number" min={0} className="w-24" value={f.sortOrder} onChange={(e) => setF((s) => ({ ...s, sortOrder: e.target.value }))} />
            </label>
            <Label className="mt-6 font-normal">
              <Checkbox checked={f.isActive} onCheckedChange={(v) => setF((s) => ({ ...s, isActive: v === true }))} />
              Visible on the website
            </Label>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter className="sm:justify-between">
          {category ? (
            <Button variant="ghost" className="text-destructive" onClick={remove} disabled={busy || category.templateCount > 0} title={category.templateCount > 0 ? "Move its templates first, or hide it instead" : undefined}>
              <Trash2 /> Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button onClick={save} loading={busy}>
              Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
