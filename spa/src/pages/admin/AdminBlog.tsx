import { useState } from "react";
import { api } from "../../lib/api";
import { Button, Card, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, Field, Modal, useResource } from "./shared";

interface Post { id: string; slug: string; title: string; excerpt: string; category: string; coverUrl: string | null; body?: string; status: string }

export function AdminBlog() {
  const { data, loading, reload } = useResource<Post[]>("/admin/blog", []);
  const [editing, setEditing] = useState<Partial<Post> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(p?: Post) {
    if (p) setEditing(await api.get<Post>(`/admin/blog/${p.id}`));
    else setEditing({ status: "DRAFT" });
  }

  async function save() {
    if (!editing) return;
    setError(null);
    const body = {
      title: editing.title, slug: editing.slug, excerpt: editing.excerpt, category: editing.category,
      cover_url: editing.coverUrl || null, body: editing.body, status: editing.status ?? "DRAFT",
    };
    try {
      if (editing.id) await api.patch(`/admin/blog/${editing.id}`, body);
      else await api.post("/admin/blog", body);
      setEditing(null);
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Blog" action={<Button onClick={() => open()}>New post</Button>} />
      <Card className="divide-y divide-border">
        {data.map((p) => (
          <div key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
            <div><p className="font-medium">{p.title}</p><p className="text-xs text-muted-foreground">{p.category} · {p.status}</p></div>
            <div className="flex gap-2">
              <button onClick={() => open(p)} className="rounded-full bg-secondary px-3 py-1 text-xs">Edit</button>
              <button onClick={async () => { if (confirm("Delete post?")) { await api.del(`/admin/blog/${p.id}`); reload(); } }} className="rounded-full bg-secondary px-3 py-1 text-xs hover:bg-destructive/10 hover:text-destructive">Delete</button>
            </div>
          </div>
        ))}
        {data.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No posts yet.</p>}
      </Card>

      {editing && (
        <Modal title={editing.id ? "Edit post" : "New post"} onClose={() => setEditing(null)}>
          <div className="grid gap-3">
            <Field label="Title"><Input value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Slug"><Input value={editing.slug ?? ""} onChange={(e) => setEditing({ ...editing, slug: e.target.value })} /></Field>
              <Field label="Category"><Input value={editing.category ?? ""} onChange={(e) => setEditing({ ...editing, category: e.target.value })} /></Field>
            </div>
            <Field label="Excerpt"><Input value={editing.excerpt ?? ""} onChange={(e) => setEditing({ ...editing, excerpt: e.target.value })} /></Field>
            <Field label="Cover image URL"><Input value={editing.coverUrl ?? ""} onChange={(e) => setEditing({ ...editing, coverUrl: e.target.value })} placeholder="https://… (optional)" /></Field>
            <Field label="Body"><textarea rows={8} className="rounded-xl border border-border px-3 py-2 text-sm" value={editing.body ?? ""} onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></Field>
            <Field label="Status">
              <select value={editing.status ?? "DRAFT"} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className="rounded-xl border border-border px-3 py-2 text-sm">
                <option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option>
              </select>
            </Field>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={save}>Save</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
