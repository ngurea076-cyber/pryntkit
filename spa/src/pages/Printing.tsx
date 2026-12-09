import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { Button, Card, Section, Spinner } from "../components/ui";

// Print-catalog prices are whole shillings (not cents).
const ksh = (n: number) => "KSh " + n.toLocaleString("en-KE", { maximumFractionDigits: 0 });

interface PrintSize { label: string; unitPrice: number }
interface PrintItem { id: string; name: string; description: string; sizes: PrintSize[]; quantities: number[]; minQuantity: number; templateCategory: string | null; active: boolean }
interface Catalog { items: PrintItem[]; discounts: { minQuantity: number; percentOff: number }[]; designFee: number }

export function Printing() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [itemId, setItemId] = useState("");
  const [sizeLabel, setSizeLabel] = useState("");
  const [qty, setQty] = useState(100);
  const [needsDesign, setNeedsDesign] = useState(false);

  useEffect(() => {
    api.get<{ value: Catalog }>("/settings/print.catalog").then((r) => {
      const items = r.value.items.filter((i) => i.active);
      setCatalog({ ...r.value, items });
      if (items[0]) { setItemId(items[0].id); setSizeLabel(items[0].sizes[0].label); setQty(items[0].quantities[1] ?? items[0].minQuantity); }
    });
  }, []);

  const item = catalog?.items.find((i) => i.id === itemId);
  const size = item?.sizes.find((s) => s.label === sizeLabel) ?? item?.sizes[0];

  const estimate = useMemo(() => {
    if (!catalog || !item || !size) return null;
    const base = size.unitPrice * qty;
    const discount = [...catalog.discounts].sort((a, b) => b.minQuantity - a.minQuantity).find((d) => qty >= d.minQuantity);
    const off = discount ? Math.round(base * (discount.percentOff / 100)) : 0;
    const design = needsDesign ? catalog.designFee : 0;
    return { base, off, design, total: base - off + design, percentOff: discount?.percentOff ?? 0 };
  }, [catalog, item, size, qty, needsDesign]);

  if (!catalog) return <Spinner />;

  const whatsapp = `https://wa.me/254700000000?text=${encodeURIComponent(`Hi PryntKit, I'd like a quote for ${qty} ${item?.name} (${size?.label}).`)}`;

  return (
    <Section className="py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Printing prices</h1>
      <p className="mb-6 text-sm text-muted-foreground">Pick a product and quantity for an instant estimate. Printing is a side service — most people just download.</p>

      <div className="grid gap-6 md:grid-cols-[1fr_320px]">
        <div className="grid gap-3 sm:grid-cols-2">
          {catalog.items.map((i) => (
            <button
              key={i.id}
              onClick={() => { setItemId(i.id); setSizeLabel(i.sizes[0].label); setQty(i.quantities[1] ?? i.minQuantity); }}
              className={`rounded-2xl border p-4 text-left transition-colors ${itemId === i.id ? "border-primary bg-secondary/60" : "border-border hover:border-primary/40"}`}
            >
              <p className="font-medium">{i.name}</p>
              <p className="text-xs text-muted-foreground">{i.description}</p>
              <p className="mt-2 text-sm text-primary-text">from {ksh(Math.min(...i.sizes.map((s) => s.unitPrice)))} each</p>
            </button>
          ))}
        </div>

        <Card className="h-fit p-5">
          <h2 className="font-medium">{item?.name}</h2>
          <div className="mt-4 grid gap-3">
            <label className="grid gap-1 text-sm">
              <span className="text-muted-foreground">Size</span>
              <select value={sizeLabel} onChange={(e) => setSizeLabel(e.target.value)} className="rounded-xl border border-border bg-white px-3 py-2">
                {item?.sizes.map((s) => <option key={s.label} value={s.label}>{s.label} — KSh {s.unitPrice}/pc</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted-foreground">Quantity</span>
              <input type="number" min={item?.minQuantity} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value)))} className="rounded-xl border border-border bg-white px-3 py-2" />
              <span className="flex flex-wrap gap-1">
                {item?.quantities.map((q) => (
                  <button key={q} onClick={() => setQty(q)} className={`rounded-full px-2 py-0.5 text-xs ${qty === q ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{q}</button>
                ))}
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={needsDesign} onChange={(e) => setNeedsDesign(e.target.checked)} />
              I need a design ({ksh(catalog.designFee)})
            </label>

            {estimate && (
              <div className="mt-2 border-t border-border pt-3 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Printing</span><span>{ksh(estimate.base)}</span></div>
                {estimate.off > 0 && <div className="flex justify-between text-success"><span>Bulk discount ({estimate.percentOff}%)</span><span>−{ksh(estimate.off)}</span></div>}
                {estimate.design > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Design</span><span>{ksh(estimate.design)}</span></div>}
                <div className="mt-1 flex justify-between text-lg font-semibold"><span>Total</span><span>{ksh(estimate.total)}</span></div>
              </div>
            )}

            <a href={whatsapp} target="_blank" rel="noreferrer"><Button className="w-full">Request quote on WhatsApp</Button></a>
            {item?.templateCategory && (
              <Link to={`/templates?category=${item.templateCategory}`} className="text-center text-xs text-primary-text hover:underline">Explore our {item.name.toLowerCase()} templates →</Link>
            )}
          </div>
        </Card>
      </div>
    </Section>
  );
}
