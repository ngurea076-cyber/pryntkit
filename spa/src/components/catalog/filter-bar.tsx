import { cn } from "@pryntkit/ui/lib/utils";
import { Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useState, useTransition } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { DropdownMenu } from "radix-ui";
import { FilterSelect } from "./filter-select";
import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@pryntkit/ui/components/dialog";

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
 * Catalog search with a focused filter dialog, access tabs, and removable active-filter chips.
 */
export function FilterBar({ categories, sizes, search, total }: FilterBarProps) {
  const navigate = useNavigate();
  const pathname = useLocation().pathname;
  const [searchParams] = useSearchParams();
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
    startTransition(() => navigate(qs ? `${pathname}?${qs}` : pathname, { preventScrollReset: true }));
  }

  const current = (key: string) => searchParams.get(key) ?? "";
  const currentList = (key: string) => current(key).split(",").map((value) => value.trim()).filter(Boolean);
  const price = current("minPrice") || current("maxPrice") ? `${current("minPrice")}-${current("maxPrice")}` : "";
  const labelOf = (options: Option[], value: string) => options.find((o) => o.value === value)?.label.replace(/\s*\(\d+\)$/, "") ?? value;

  // Active detail filters, shown as removable chips.
  const chips: { key: string; label: string; clear: Record<string, string> }[] = [];
  for (const value of currentList("category")) chips.push({ key: `category:${value}`, label: labelOf(categories, value), clear: { category: currentList("category").filter((item) => item !== value).join(",") } });
  for (const value of currentList("size")) chips.push({ key: `size:${value}`, label: labelOf(sizes, value), clear: { size: currentList("size").filter((item) => item !== value).join(",") } });
  for (const value of currentList("orientation")) chips.push({ key: `orientation:${value}`, label: labelOf(orientationOptions, value), clear: { orientation: currentList("orientation").filter((item) => item !== value).join(",") } });
  if (price) chips.push({ key: "price", label: labelOf(priceOptions, price), clear: { minPrice: "", maxPrice: "" } });
  const hasAny = chips.length > 0 || searchParams.has("q") || searchParams.has("access");

  return (
    <div className={cn("grid gap-5 transition-opacity", isPending && "opacity-60")} aria-busy={isPending}>
      {/* Toolbar */}
      <div className="grid gap-3">
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">{search}</div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
            chips.length ? "border-primary/40 bg-secondary/60 text-primary-text" : "bg-white hover:border-primary/40 hover:text-primary-text",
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
      <div className="flex min-w-0 snap-x snap-mandatory gap-2 overflow-x-auto whitespace-nowrap text-xs text-muted-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Suggested searches">
        {["Bingwa Sokoni", "Paybill sticker", "Christmas business card"].map((keyword) => (
          <button key={keyword} type="button" onClick={() => update({ q: keyword })} className="shrink-0 snap-start rounded-full border bg-white px-3 py-1.5 transition-colors hover:border-primary/40 hover:text-primary-text">
            {keyword}
          </button>
        ))}
      </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Filter templates</DialogTitle>
          <DialogDescription>Choose one or more categories, sizes, layouts, and a price range.</DialogDescription>
          </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <FilterSelect
            label="Sort"
            className="sm:hidden"
            value={current("sort") || "featured"}
            options={sortOptions}
            onChange={(v) => update({ sort: v === "featured" ? "" : v })}
          />
          <MultiFilter label="Categories" options={categories} selected={currentList("category")} onChange={(values) => update({ category: values.join(",") })} />
          <MultiFilter label="Sizes" options={sizes} selected={currentList("size")} onChange={(values) => update({ size: values.join(",") })} />
          <MultiFilter label="Orientation" options={orientationOptions.filter((option) => option.value)} selected={currentList("orientation")} onChange={(values) => update({ orientation: values.join(",") })} />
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
          <DialogFooter>
            <DialogClose asChild><Button variant="secondary">Done</Button></DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
                  active ? "border-primary text-primary-text" : "border-transparent text-muted-foreground hover:text-foreground",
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
            onClick={() => startTransition(() => navigate(pathname, { preventScrollReset: true }))}
            className="px-1 text-xs font-medium text-primary-text hover:underline"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

function MultiFilter({ label, options, selected, onChange }: { label: string; options: Option[]; selected: string[]; onChange: (values: string[]) => void }) {
  const selectedLabel = selected.length === 0
    ? `Any ${label.toLowerCase()}`
    : selected.length === 1
      ? options.find((option) => option.value === selected[0])?.label.replace(/\s*\(\d+\)$/, "") ?? selected[0]
      : `${selected.length} selected`;

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={`${label}: ${selectedLabel}`}
        className="group inline-flex h-11 min-w-0 w-full items-center justify-between gap-3 rounded-full border bg-white px-4 text-left text-sm outline-none transition-colors hover:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-ring/30 data-[state=open]:border-primary/60"
      >
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="shrink-0 text-muted-foreground">{label}:</span>
          <span className={cn("truncate font-medium", selected.length > 0 && "text-primary-text")}>{selectedLabel}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          className="z-[60] max-h-[min(18rem,var(--radix-dropdown-menu-content-available-height))] min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto rounded-2xl border bg-popover p-1.5 shadow-[0_16px_40px_-12px_rgb(11_27_63/0.25)] data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-[11px] font-medium tracking-[0.15em] text-muted-foreground uppercase">
            {label}
          </DropdownMenu.Label>
          {options.length > 0 ? options.map((option) => (
            <DropdownMenu.CheckboxItem
              key={option.value}
              checked={selected.includes(option.value)}
              onCheckedChange={(checked) => onChange(checked ? [...selected, option.value] : selected.filter((value) => value !== option.value))}
              onSelect={(event) => event.preventDefault()}
              className="relative flex cursor-pointer items-center justify-between gap-6 rounded-xl px-3 py-2.5 text-sm outline-none select-none data-[highlighted]:bg-secondary data-[state=checked]:font-medium data-[state=checked]:text-primary-text"
            >
              <span className="truncate">{option.label.replace(/\s*\(\d+\)$/, "")}</span>
              <DropdownMenu.ItemIndicator><Check className="size-4" aria-hidden /></DropdownMenu.ItemIndicator>
            </DropdownMenu.CheckboxItem>
          )) : <DropdownMenu.Item disabled className="px-3 py-2.5 text-sm text-muted-foreground">No options available.</DropdownMenu.Item>}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
