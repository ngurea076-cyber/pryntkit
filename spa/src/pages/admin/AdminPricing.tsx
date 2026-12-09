import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { Button, Card, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, useResource } from "./shared";

interface Size { label: string; unitPrice: number }
interface Item { id: string; name: string; description: string; icon: string; sizes: Size[]; quantities: number[]; minQuantity: number; templateCategory: string | null; active: boolean }
interface Catalog { items: Item[]; discounts: { minQuantity: number; percentOff: number }[]; designFee: number }
const ICONS = ["posters", "flyers", "business-cards", "invitations", "certificates", "banners", "menus", "stickers", "other"];

export function AdminPricing() {
  const { data, loading, reload } = useResource<{ value: Catalog }>("/admin/settings/print.catalog", { value: { items: [], discounts: [], designFee: 0 } });
  const [draft, setDraft] = useState<Catalog | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const cat = draft ?? data.value;
  const update = (patch: Partial<Catalog>) => setDraft({ ...cat, ...patch });
  const setItem = (i: number, patch: Partial<Item>) => update({ items: cat.items.map((it, idx) => (idx === i ? { ...it, ...patch } : it)) });

  async function save() {
    setMsg(null);
    try {
      await api.put("/admin/settings/print.catalog", { value: cat });
      setMsg("Saved");
      reload();
      setDraft(null);
    } catch (e) {
      setMsg(errorText(e));
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Print pricing" description="Products, sizes and prices shown on the printing page (whole shillings)." action={<Button onClick={save}>Save</Button>} />
      {msg && <p className="mb-3 text-sm text-muted-foreground">{msg}</p>}

      <Card className="mb-4 flex items-center gap-3 p-4 text-sm">
        <span className="font-medium">Design fee</span>
        <Input type="number" className="w-32" value={cat.designFee} onChange={(e) => update({ designFee: Number(e.target.value) })} />
      </Card>

      <div className="grid gap-3">
        {cat.items.map((item, i) => (
          <Card key={i} className="p-4">
            <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input value={item.name} onChange={(e) => setItem(i, { name: e.target.value })} placeholder="Product name" />
              <select value={item.icon} onChange={(e) => setItem(i, { icon: e.target.value })} className="rounded-xl border border-border px-3 py-2 text-sm">
                {ICONS.map((ic) => <option key={ic}>{ic}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={item.active} onChange={(e) => setItem(i, { active: e.target.checked })} /> Active</label>
            </div>
            <Input className="mb-3" value={item.description} onChange={(e) => setItem(i, { description: e.target.value })} placeholder="Description" />

            <p className="mb-1 text-xs font-medium text-muted-foreground">Sizes &amp; unit price</p>
            <div className="grid gap-2">
              {item.sizes.map((s, si) => (
                <div key={si} className="flex gap-2">
                  <Input value={s.label} onChange={(e) => setItem(i, { sizes: item.sizes.map((x, xi) => (xi === si ? { ...x, label: e.target.value } : x)) })} placeholder="Size label" />
                  <Input type="number" className="w-28" value={s.unitPrice} onChange={(e) => setItem(i, { sizes: item.sizes.map((x, xi) => (xi === si ? { ...x, unitPrice: Number(e.target.value) } : x)) })} />
                  <button onClick={() => setItem(i, { sizes: item.sizes.filter((_, xi) => xi !== si) })} className="px-2 text-destructive"><Trash2 className="size-4" /></button>
                </div>
              ))}
              <button onClick={() => setItem(i, { sizes: [...item.sizes, { label: "New size", unitPrice: 0 }] })} className="inline-flex w-fit items-center gap-1 text-xs text-primary-text"><Plus className="size-3" /> Add size</button>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <label className="text-xs">Quantities (comma)<Input value={item.quantities.join(", ")} onChange={(e) => setItem(i, { quantities: e.target.value.split(",").map((n) => Number(n.trim())).filter(Boolean) })} /></label>
              <label className="text-xs">Min quantity<Input type="number" value={item.minQuantity} onChange={(e) => setItem(i, { minQuantity: Number(e.target.value) })} /></label>
              <label className="text-xs">Template category<Input value={item.templateCategory ?? ""} onChange={(e) => setItem(i, { templateCategory: e.target.value || null })} placeholder="slug (optional)" /></label>
            </div>
            <button onClick={() => update({ items: cat.items.filter((_, idx) => idx !== i) })} className="mt-3 text-xs text-destructive">Remove product</button>
          </Card>
        ))}
        <Button variant="outline" onClick={() => update({ items: [...cat.items, { id: `product-${cat.items.length + 1}`, name: "New product", description: "", icon: "other", sizes: [{ label: "A4", unitPrice: 50 }], quantities: [10, 50, 100], minQuantity: 1, templateCategory: null, active: true }] })}>
          <Plus className="size-4" /> Add product
        </Button>
      </div>
    </div>
  );
}
