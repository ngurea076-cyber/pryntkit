import { useState } from "react";
import { api } from "../../lib/api";
import { Button, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, Field, useResource } from "./shared";

interface Hero { left: string | null; center: string | null; right: string | null }

export function AdminHero() {
  const { data, loading, reload } = useResource<{ value: Hero; isDefault: boolean }>("/admin/settings/home.hero", { value: { left: null, center: null, right: null }, isDefault: true });
  const [value, setValue] = useState<Hero | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const v = value ?? data.value;

  async function save() {
    setMsg(null);
    try {
      await api.put("/admin/settings/home.hero", { value: v });
      setMsg("Saved");
      reload();
    } catch (e) {
      setMsg(errorText(e));
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Homepage images" description="The three cards in the homepage hero. Leave blank for a placeholder." />
      <div className="grid max-w-lg gap-3">
        {(["left", "center", "right"] as const).map((k) => (
          <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} image URL`}>
            <Input value={v[k] ?? ""} onChange={(e) => setValue({ ...v, [k]: e.target.value || null })} placeholder="https://… or /path" />
          </Field>
        ))}
        <div className="flex items-center gap-3">
          <Button onClick={save}>Save</Button>
          {msg && <span className="text-sm text-muted-foreground">{msg}</span>}
        </div>
      </div>
    </div>
  );
}
