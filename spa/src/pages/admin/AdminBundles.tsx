import { useEffect, useState } from "react";
import { api, formatKsh } from "../../lib/api";
import type { Paginated, TemplateCardData } from "../../lib/types";
import { Button, Card, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, Field, Modal, useResource } from "./shared";

interface Bundle { id: string; title: string; description: string; priceCents: number; accessDays: number; status: string; templateIds: string[]; coverUrl: string | null }

export function AdminBundles() {
  const { data, loading, reload } = useResource<Bundle[]>("/admin/bundles", []);
  const [editing, setEditing] = useState<Partial<Bundle> | null>(null);
  const [templates, setTemplates] = useState<TemplateCardData[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<Paginated<TemplateCardData>>("/admin/templates?status=PUBLISHED&perPage=50").then((r) => setTemplates(r.data));
  }, []);

  async function save() {
    if (!editing) return;
    setError(null);
    const body = {
      title: editing.title, description: editing.description, cover_url: editing.coverUrl || null,
      price_cents: editing.priceCents ?? 0, access_days: editing.accessDays ?? 7, status: editing.status ?? "DRAFT",
      template_ids: editing.templateIds ?? [],
    };
    try {
      if (editing.id) await api.patch(`/admin/bundles/${editing.id}`, body);
      else await api.post("/admin/bundles", body);
      setEditing(null);
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (loading) return <Spinner />;
  const ids = editing?.templateIds ?? [];

  return (
    <div>
      <AdminHeading title="Bundles" action={<Button onClick={() => setEditing({ status: "DRAFT", accessDays: 14, priceCents: 50000, templateIds: [] })}>New bundle</Button>} />
      <Card className="divide-y divide-border">
        {data.map((b) => (
          <div key={b.id} className="flex items-center justify-between px-4 py-3 text-sm">
            <div><p className="font-medium">{b.title}</p><p className="text-xs text-muted-foreground">{formatKsh(b.priceCents)} · {b.templateIds.length} templates · {b.status}</p></div>
            <button onClick={() => setEditing(b)} className="rounded-full bg-secondary px-3 py-1 text-xs">Edit</button>
          </div>
        ))}
        {data.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No bundles yet.</p>}
      </Card>

      {editing && (
        <Modal title={editing.id ? "Edit bundle" : "New bundle"} onClose={() => setEditing(null)}>
          <div className="grid gap-3">
            <Field label="Title"><Input value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
            <Field label="Description"><Input value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Price (cents)"><Input type="number" value={editing.priceCents ?? 0} onChange={(e) => setEditing({ ...editing, priceCents: Number(e.target.value) })} /></Field>
              <Field label="Access days"><Input type="number" value={editing.accessDays ?? 14} onChange={(e) => setEditing({ ...editing, accessDays: Number(e.target.value) })} /></Field>
              <Field label="Status">
                <select value={editing.status ?? "DRAFT"} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className="rounded-xl border border-border px-3 py-2 text-sm">
                  <option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option>
                </select>
              </Field>
            </div>
            <Field label="Templates in this bundle">
              <div className="grid max-h-48 gap-1 overflow-y-auto rounded-xl border border-border p-2">
                {templates.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={ids.includes(t.id)} onChange={(e) => setEditing({ ...editing, templateIds: e.target.checked ? [...ids, t.id] : ids.filter((x) => x !== t.id) })} />
                    {t.title}
                  </label>
                ))}
              </div>
            </Field>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={save}>Save</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
