import { useState } from "react";
import { api } from "../../lib/api";
import { Button, Card, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, Field, Modal, useResource } from "./shared";

interface Banner { id: string; placement: string; title: string; body: string | null; ctaLabel: string | null; ctaHref: string | null; backgroundColor: string; textColor: string; isActive: boolean; sortOrder: number }
const PLACEMENTS = ["ANNOUNCEMENT_BAR", "HOME_PROMO", "TEMPLATES_TOP"];

export function AdminBanners() {
  const { data, loading, reload } = useResource<Banner[]>("/admin/banners", []);
  const [editing, setEditing] = useState<Partial<Banner> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!editing) return;
    setError(null);
    const body = {
      placement: editing.placement, title: editing.title, body: editing.body || null,
      cta_label: editing.ctaLabel || null, cta_href: editing.ctaHref || null,
      background_color: editing.backgroundColor ?? "#171a20", text_color: editing.textColor ?? "#ffffff",
      is_active: editing.isActive ?? true, sort_order: editing.sortOrder ?? 0,
    };
    try {
      if (editing.id) await api.patch(`/admin/banners/${editing.id}`, body);
      else await api.post("/admin/banners", body);
      setEditing(null);
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Banners" action={<Button onClick={() => setEditing({ placement: "ANNOUNCEMENT_BAR", isActive: true, backgroundColor: "#0b4fd9", textColor: "#ffffff" })}>New banner</Button>} />
      <Card className="divide-y divide-border">
        {data.map((b) => (
          <div key={b.id} className="flex items-center justify-between px-4 py-3 text-sm">
            <div><p className="font-medium">{b.title}</p><p className="text-xs text-muted-foreground">{b.placement} · {b.isActive ? "active" : "hidden"}</p></div>
            <div className="flex gap-2">
              <button onClick={() => setEditing(b)} className="rounded-full bg-secondary px-3 py-1 text-xs">Edit</button>
              <button onClick={async () => { if (confirm("Delete banner?")) { await api.del(`/admin/banners/${b.id}`); reload(); } }} className="rounded-full bg-secondary px-3 py-1 text-xs hover:bg-destructive/10 hover:text-destructive">Delete</button>
            </div>
          </div>
        ))}
        {data.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No banners.</p>}
      </Card>

      {editing && (
        <Modal title={editing.id ? "Edit banner" : "New banner"} onClose={() => setEditing(null)}>
          <div className="grid gap-3">
            <Field label="Placement">
              <select value={editing.placement} onChange={(e) => setEditing({ ...editing, placement: e.target.value })} className="rounded-xl border border-border px-3 py-2 text-sm">
                {PLACEMENTS.map((p) => <option key={p}>{p}</option>)}
              </select>
            </Field>
            <Field label="Title"><Input value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
            <Field label="Body"><Input value={editing.body ?? ""} onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Button label"><Input value={editing.ctaLabel ?? ""} onChange={(e) => setEditing({ ...editing, ctaLabel: e.target.value })} /></Field>
              <Field label="Button link"><Input value={editing.ctaHref ?? ""} onChange={(e) => setEditing({ ...editing, ctaHref: e.target.value })} /></Field>
              <Field label="Background"><Input type="color" value={editing.backgroundColor ?? "#0b4fd9"} onChange={(e) => setEditing({ ...editing, backgroundColor: e.target.value })} /></Field>
              <Field label="Text colour"><Input type="color" value={editing.textColor ?? "#ffffff"} onChange={(e) => setEditing({ ...editing, textColor: e.target.value })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.isActive ?? true} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} /> Active</label>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={save}>Save</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
