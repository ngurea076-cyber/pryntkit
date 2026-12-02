import { useState } from "react";
import { api } from "../../lib/api";
import { Button, Card, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, Field, Modal, useResource } from "./shared";

interface Cat { id: string; slug: string; name: string; description: string | null; sortOrder: number; isActive: boolean; templateCount: number }

export function AdminCategories() {
  const { data, loading, reload } = useResource<Cat[]>("/admin/categories", []);
  const [editing, setEditing] = useState<Partial<Cat> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!editing) return;
    setError(null);
    const body = { name: editing.name, slug: editing.slug, description: editing.description, sort_order: editing.sortOrder ?? 0, is_active: editing.isActive ?? true };
    try {
      if (editing.id) await api.patch(`/admin/categories/${editing.id}`, body);
      else await api.post("/admin/categories", body);
      setEditing(null);
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this category?")) return;
    try {
      await api.del(`/admin/categories/${id}`);
      reload();
    } catch (e) {
      alert(errorText(e));
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Categories" action={<Button onClick={() => setEditing({ isActive: true, sortOrder: 0 })}>New category</Button>} />
      <Card className="divide-y divide-border">
        {data.map((c) => (
          <div key={c.id} className="flex items-center justify-between px-4 py-3 text-sm">
            <div>
              <p className="font-medium">{c.name} {!c.isActive && <span className="text-xs text-muted-foreground">(hidden)</span>}</p>
              <p className="text-xs text-muted-foreground">/{c.slug} · {c.templateCount} templates</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setEditing(c)} className="rounded-full bg-secondary px-3 py-1 text-xs">Edit</button>
              <button onClick={() => remove(c.id)} className="rounded-full bg-secondary px-3 py-1 text-xs hover:bg-destructive/10 hover:text-destructive">Delete</button>
            </div>
          </div>
        ))}
      </Card>

      {editing && (
        <Modal title={editing.id ? "Edit category" : "New category"} onClose={() => setEditing(null)}>
          <div className="grid gap-3">
            <Field label="Name"><Input value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label="Slug"><Input value={editing.slug ?? ""} onChange={(e) => setEditing({ ...editing, slug: e.target.value })} placeholder="lowercase-with-dashes" /></Field>
            <Field label="Description"><Input value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sort order"><Input type="number" value={editing.sortOrder ?? 0} onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) })} /></Field>
              <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.isActive ?? true} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} /> Active</label>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={save}>Save</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
