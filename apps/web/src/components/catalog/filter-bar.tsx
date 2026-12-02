"use client";

import { cn } from "@pryntkit/ui/lib/utils";
import { SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { FilterSelect } from "./filter-select";

interface Option {
  value: string;
  label: string;
}

interface FilterBarProps {
  categories: Option[];
  sizes: Option[];
  /** The search box, rendered at the start of the toolbar. */
  search?: React.ReactNode;
  /** Number of matching templates, shown beside the tabs. */
  total?: number;
}

const accessOptions: Option[] = [
  { value: "", label: "All" },
  { value: "free", label: "Free" },
  { value: "premium", label: "Premium" },
];
const orientationOptions: Option[] = [
  { value: "", label: "Any" },
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
  { value: "square", label: "Square" },
];
const sortOptions: Option[] = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
];
const priceOptions: Option[] = [
  { value: "", label: "Any" },
  { value: "0-200", label: "Up to KSh 200" },
  { value: "200-400", label: "KSh 200 – 400" },
  { value: "400-", label: "KSh 400+" },
];


/**
 * Minimal catalogue controls: search + Filters toggle + sort on one row, access as text tabs,
 * the detailed filters tucked into a collapsible panel, and active filters as removable chips.
 */
export function FilterBar({ categories, sizes, search, total }: FilterBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete("page"); // any filter change returns to the first page
    const qs = next.toString();
    startTransition(() => router.push((qs ? `${pathname}?${qs}` : pathname) as never, { scroll: false }));
  }

  const current = (key: string) => searchParams.get(key) ?? "";
  const price = current("minPrice") || current("maxPrice") ? `${current("minPrice")}-${current("maxPrice")}` : "";
  const labelOf = (options: Option[], value: string) => options.find((o) => o.value === value)?.label.replace(/\s*\(\d+\)$/, "") ?? value;

  // Active detail filters, shown as removable chips.
  const chips: { key: string; label: string; clear: Record<string, string> }[] = [];
  if (current("category")) chips.push({ key: "category", label: labelOf(categories, current("category")), clear: { category: "" } });
  if (current("size")) chips.push({ key: "size", label: labelOf(sizes, current("size")), clear: { size: "" } });
  if (current("orientation")) chips.push({ key: "orientation", label: labelOf(orientationOptions, current("orientation")), clear: { orientation: "" } });
  if (price) chips.push({ key: "price", label: labelOf(priceOptions, price), clear: { minPrice: "", maxPrice: "" } });
  const hasAny = chips.length > 0 || searchParams.has("q") || searchParams.has("access");

  return (
    <div className={cn("grid gap-5 transition-opacity", isPending && "opacity-60")} aria-busy={isPending}>
      {/* Toolbar */}
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">{search}</div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="catalog-filters"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
            open || chips.length ? "border-primary/40 bg-secondary/60 text-primary" : "bg-white hover:border-primary/40 hover:text-primary",
          )}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          Filters
          {chips.length > 0 && (
            <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">{chips.length}</span>
          )}
        </button>
        <FilterSelect
          label="Sort"
          variant="ghost"
          align="end"
          className="hidden shrink-0 sm:inline-flex"
          value={current("sort") || "featured"}
          options={sortOptions}
          onChange={(v) => update({ sort: v === "featured" ? "" : v })}
        />
      </div>

      {/* Collapsible detail filters */}
      <div id="catalog-filters" hidden={!open} className="rounded-2xl border bg-surface/60 p-3 sm:p-4">
        <div className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
          <FilterSelect
            label="Sort"
            className="sm:hidden"
            value={current("sort") || "featured"}
            options={sortOptions}
            onChange={(v) => update({ sort: v === "featured" ? "" : v })}
          />
          <FilterSelect
            label="Category"
            value={current("category")}
            options={[{ value: "", label: "All" }, ...categories]}
            onChange={(v) => update({ category: v })}
          />
          <FilterSelect label="Size" value={current("size")} options={[{ value: "", label: "Any" }, ...sizes]} onChange={(v) => update({ size: v })} />
          <FilterSelect label="Orientation" value={current("orientation")} options={orientationOptions} onChange={(v) => update({ orientation: v })} />
          <FilterSelect
            label="Price"
            value={price}
            options={priceOptions}
            onChange={(v) => {
              const [min = "", max = ""] = v.split("-");
              update({ minPrice: min, maxPrice: max });
            }}
          />
        </div>
      </div>

      {/* Access tabs + count */}
      <div className="flex items-end justify-between gap-4 border-b">
        <div className="-mb-px flex gap-6" role="radiogroup" aria-label="Access">
          {accessOptions.map((o) => {
            const active = current("access") === o.value;
            return (
              <button
                key={o.value || "all"}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => update({ access: o.value })}
                className={cn(
                  "border-b-2 pb-3 text-sm font-medium transition-colors",
                  active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        {total !== undefined && (
          <p className="pb-3 text-sm text-muted-foreground" aria-live="polite">
            {total.toLocaleString("en-KE")} {total === 1 ? "template" : "templates"}
          </p>
        )}
      </div>

      {/* Active filters */}
      {(chips.length > 0 || hasAny) && (chips.length > 0 || searchParams.has("q")) && (
        <div className="-mt-1 flex flex-wrap items-center gap-2">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => update(c.clear)}
              className="inline-flex items-center gap-1.5 rounded-full bg-secondary py-1.5 pr-2.5 pl-3.5 text-xs font-medium text-secondary-foreground hover:bg-secondary-hover"
              aria-label={`Remove filter: ${c.label}`}
            >
              {c.label} <X className="size-3.5" aria-hidden />
            </button>
          ))}
          <button
            type="button"
            onClick={() => startTransition(() => router.push(pathname as never, { scroll: false }))}
            className="px-1 text-xs font-medium text-primary hover:underline"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

