import { useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { can } from "../../lib/permissions";
import { Button, Card, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, Modal, useResource } from "./shared";

interface AdminUser { id: string; name: string; email: string; role: string; roles: string[]; accountType: string; banned: boolean }
interface UsersResponse { data: AdminUser[]; availableRoles: { name: string; label: string }[] }

export function AdminUsers() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const { data, loading, reload } = useResource<UsersResponse>(`/admin/users?q=${encodeURIComponent(q)}`, { data: [], availableRoles: [] });
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const canAssign = user ? can(user.roles, "role", "assign") : false;

  function openRoles(u: AdminUser) {
    setEditing(u);
    setSelected(u.roles);
    setError(null);
  }

  async function saveRoles() {
    if (!editing) return;
    try {
      await api.patch(`/admin/users/${editing.id}/roles`, { roles: selected.length ? selected : ["customer"] });
      setEditing(null);
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Users & roles" action={
        <form onSubmit={(e) => { e.preventDefault(); reload(); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="w-56" /></form>
      } />
      <Card className="divide-y divide-border">
        {data.data.map((u) => (
          <div key={u.id} className="flex items-center justify-between px-4 py-3 text-sm">
            <div>
              <p className="font-medium">{u.name}</p>
              <p className="text-xs text-muted-foreground">{u.email} · {u.roles.join(", ")} · {u.accountType}</p>
            </div>
            {canAssign && <button onClick={() => openRoles(u)} className="rounded-full bg-secondary px-3 py-1 text-xs">Edit roles</button>}
          </div>
        ))}
      </Card>

      {editing && (
        <Modal title={`Roles — ${editing.name}`} onClose={() => setEditing(null)}>
          <div className="grid gap-2">
            {data.availableRoles.filter((r) => r.name !== "customer").map((r) => (
              <label key={r.name} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(r.name)}
                  onChange={(e) => setSelected(e.target.checked ? [...selected, r.name] : selected.filter((x) => x !== r.name))}
                />
                {r.label}
              </label>
            ))}
            <p className="text-xs text-muted-foreground">No staff roles selected = a normal customer.</p>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={saveRoles}>Save</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
