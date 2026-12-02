"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { PrintCatalog } from "@/lib/settings";
import { SaveBar, slugify, useSetting } from "./content-shared";

const ICONS = ["posters", "flyers", "business-cards", "invitations", "certificates", "banners", "menus", "stickers", "other"] as const;
type Item = PrintCatalog["items"][number];
const selectClass = "h-10 w-full rounded-full border bg-white px-3 text-sm";

/** Admin → Printing: products, sizes & prices, quick quantities, minimums, bulk discounts and design fee. */
export function PriceListEditor({ initial, categories, canEdit }: { initial: PrintCatalog; categories: { slug: string; name: string }[]; canEdit: boolean }) {
  const { value, setValue, status, save, reset } = useSetting<PrintCatalog>("print.catalog", initial);
  const setItem = (i: number, patch: Partial<Item>) => setValue((v) => ({ ...v, items: v.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const move = (i: number, d: -1 | 1) =>
    setValue((v) => {
      const items = [...v.items];
      const [x] = items.splice(i, 1);
      items.splice(i + d, 0, x!);
      return { ...v, items };
    });

  return (
    <fieldset disabled={!canEdit} className="grid gap-6">
      <div className="grid gap-4">
        {value.items.map((it, i) => (
          <details key={i} className="rounded-2xl border bg-white p-4" open={!it.name}>
            <summary className="flex cursor-pointer items-center justify-between gap-3">
              <span className="font-medium">
                {it.name || "New product"}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  · {it.sizes.length} sizes · min {it.minQuantity}
                  {!it.active && " · hidden"}
                </span>
              </span>
              <span className="flex gap-1" onClick={(e) => e.preventDefault()}>
                <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Move down" disabled={i === value.items.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label={`Remove ${it.name}`}
                  onClick={() => window.confirm(`Remove ${it.name || "this product"}?`) && setValue((v) => ({ ...v, items: v.items.filter((_, j) => j !== i) }))}
                >
                  <Trash2 />
                </Button>
              </span>
            </summary>

            <div className="mt-4 grid gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name">
                  <Input value={it.name} maxLength={60} onChange={(e) => setItem(i, { name: e.target.value, ...(it.id.startsWith("new-") || !it.id ? { id: slugify(e.target.value) || it.id } : {}) })} />
                </Field>
                <Field label="Short description">
                  <Input value={it.description} maxLength={120} onChange={(e) => setItem(i, { description: e.target.value })} />
                </Field>
                <Field label="Icon">
                  <select className={selectClass} value={it.icon} onChange={(e) => setItem(i, { icon: e.target.value as Item["icon"] })}>
                    {ICONS.map((ic) => (
                      <option key={ic} value={ic}>
                        {ic}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="“Explore templates” category">
                  <select className={selectClass} value={it.templateCategory ?? ""} onChange={(e) => setItem(i, { templateCategory: e.target.value || null })}>
                    <option value="">All templates</option>
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Minimum order">
                  <Input type="number" min={1} value={it.minQuantity} onChange={(e) => setItem(i, { minQuantity: Math.max(1, Number(e.target.value) || 1) })} />
                </Field>
                <Field label="Quick quantities (comma separated)">
                  <Input
                    defaultValue={it.quantities.join(", ")}
                    onBlur={(e) =>
                      setItem(i, {
                        quantities: e.target.value
                          .split(/[,\s]+/)
                          .map(Number)
                          .filter((n) => Number.isInteger(n) && n > 0)
                          .slice(0, 8),
                      })
                    }
                  />
                </Field>
              </div>

              <div className="grid gap-2">
                <p className="text-sm font-medium">Sizes & price per item (KSh)</p>
                {it.sizes.map((s, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <Input
                      aria-label="Size"
                      value={s.label}
                      maxLength={40}
                      onChange={(e) => setItem(i, { sizes: it.sizes.map((x, m) => (m === k ? { ...x, label: e.target.value } : x)) })}
                    />
                    <Input
                      aria-label="Price"
                      type="number"
                      min={0}
                      className="w-32"
                      value={s.unitPrice}
                      onChange={(e) => setItem(i, { sizes: it.sizes.map((x, m) => (m === k ? { ...x, unitPrice: Math.max(0, Math.round(Number(e.target.value) || 0)) } : x)) })}
                    />
                    <Button type="button" size="icon" variant="ghost" className="size-9 shrink-0" aria-label="Remove size" disabled={it.sizes.length === 1} onClick={() => setItem(i, { sizes: it.sizes.filter((_, m) => m !== k) })}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button type="button" size="sm" variant="ghost" className="w-fit" onClick={() => setItem(i, { sizes: [...it.sizes, { label: "", unitPrice: 0 }] })}>
                  <Plus /> Add size
                </Button>
              </div>

              <Label className="font-normal">
                <Checkbox checked={it.active} onCheckedChange={(v) => setItem(i, { active: v === true })} />
                Show on the printing page
              </Label>
            </div>
          </details>
        ))}
        <Button
          type="button"
          variant="secondary"
          className="w-fit"
          onClick={() =>
            setValue((v) => ({
              ...v,
              items: [...v.items, { id: `new-${v.items.length + 1}`, name: "", description: "", icon: "other", sizes: [{ label: "A4", unitPrice: 0 }], quantities: [10, 50, 100], minQuantity: 1, templateCategory: null, active: true }],
            }))
          }
        >
          <Plus /> Add product
        </Button>
      </div>

      <div className="grid gap-4 rounded-2xl border bg-white p-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <p className="text-sm font-medium">Bulk discounts</p>
          {value.discounts.map((d, k) => (
            <div key={k} className="flex items-center gap-2 text-sm">
              From
              <Input aria-label="Minimum quantity" type="number" min={1} className="w-28" value={d.minQuantity} onChange={(e) => setValue((v) => ({ ...v, discounts: v.discounts.map((x, m) => (m === k ? { ...x, minQuantity: Math.max(1, Number(e.target.value) || 1) } : x)) }))} />
              items:
              <Input aria-label="Percent off" type="number" min={0} max={90} className="w-20" value={d.percentOff} onChange={(e) => setValue((v) => ({ ...v, discounts: v.discounts.map((x, m) => (m === k ? { ...x, percentOff: Math.min(90, Math.max(0, Number(e.target.value) || 0)) } : x)) }))} />
              % off
              <Button type="button" size="icon" variant="ghost" className="size-9" aria-label="Remove discount" onClick={() => setValue((v) => ({ ...v, discounts: v.discounts.filter((_, m) => m !== k) }))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="ghost" className="w-fit" onClick={() => setValue((v) => ({ ...v, discounts: [...v.discounts, { minQuantity: 100, percentOff: 5 }] }))}>
            <Plus /> Add discount
          </Button>
        </div>
        <Field label="Design service fee (KSh, once per order)">
          <Input type="number" min={0} value={value.designFee} onChange={(e) => setValue((v) => ({ ...v, designFee: Math.max(0, Math.round(Number(e.target.value) || 0)) }))} />
        </Field>
      </div>

      <SaveBar status={status} onSave={save} onReset={reset} canEdit={canEdit} />
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}
