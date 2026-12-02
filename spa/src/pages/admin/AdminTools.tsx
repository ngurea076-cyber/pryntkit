import { useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { Button, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, useResource } from "./shared";

interface Tool { id: string; label: string; description: string; icon: string; href: string | null }
const ICONS = ["eraser", "sparkles", "image", "wand", "scissors", "palette", "qr", "type", "crop", "layers"];

export function AdminTools() {
  const { data, loading, reload } = useResource<{ value: { tools: Tool[] } }>("/admin/settings/nav.tools", { value: { tools: [] } });
  const [tools, setTools] = useState<Tool[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const list = tools ?? data.value.tools;

  function set(i: number, patch: Partial<Tool>) {
    setTools(list.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));
  }

  async function save() {
    setMsg(null);
    try {
      await api.put("/admin/settings/nav.tools", { value: { tools: list } });
      setMsg("Saved");
      reload();
      setTools(null);
    } catch (e) {
      setMsg(errorText(e));
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Tools menu" description="The Tools dropdown in the header. Leave the link blank to show “Coming soon”." action={
        <Button variant="outline" onClick={() => setTools([...list, { id: "new-tool", label: "New tool", description: "", icon: "sparkles", href: null }])}>Add tool</Button>
      } />
      <div className="grid gap-3">
        {list.map((t, i) => (
          <div key={i} className="grid gap-2 rounded-2xl border border-border p-4 sm:grid-cols-2">
            <Input value={t.id} onChange={(e) => set(i, { id: e.target.value })} placeholder="id (slug)" />
            <Input value={t.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Label" />
            <Input value={t.description} onChange={(e) => set(i, { description: e.target.value })} placeholder="Description" />
            <select value={t.icon} onChange={(e) => set(i, { icon: e.target.value })} className="rounded-xl border border-border px-3 py-2 text-sm">
              {ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
            </select>
            <Input value={t.href ?? ""} onChange={(e) => set(i, { href: e.target.value || null })} placeholder="Link (blank = Coming soon)" />
            <button onClick={() => setTools(list.filter((_, idx) => idx !== i))} className="inline-flex items-center justify-center gap-1 rounded-xl border border-border text-sm text-destructive hover:bg-destructive/5"><Trash2 className="size-4" /> Remove</button>
          </div>
        ))}
        <div className="flex items-center gap-3"><Button onClick={save}>Save</Button>{msg && <span className="text-sm text-muted-foreground">{msg}</span>}</div>
      </div>
    </div>
  );
}
