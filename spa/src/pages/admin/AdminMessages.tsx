import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { can } from "../../lib/permissions";
import { Card, Spinner } from "../../components/ui";
import { AdminHeading, useResource } from "./shared";

interface Message { id: string; name: string; email: string; phone: string | null; topic: string; message: string; status: string; createdAt: string }

export function AdminMessages() {
  const { user } = useAuth();
  const { data, loading, reload } = useResource<Message[]>("/admin/contact-messages", []);
  const canReply = user ? can(user.roles, "support", "reply") : false;

  async function setStatus(id: string, status: string) {
    await api.patch(`/admin/contact-messages/${id}`, { status });
    reload();
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Contact messages" description="Enquiries from the contact form." />
      <div className="grid gap-3">
        {data.map((m) => (
          <Card key={m.id} className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-medium">{m.name} <span className="text-xs text-muted-foreground">· {m.topic}</span></p>
                <p className="text-xs text-muted-foreground">{m.email}{m.phone ? ` · ${m.phone}` : ""} · {new Date(m.createdAt).toLocaleString()}</p>
              </div>
              {canReply && (
                <select value={m.status} onChange={(e) => setStatus(m.id, e.target.value)} className="rounded-lg border border-border px-2 py-1 text-xs">
                  <option value="NEW">New</option><option value="READ">Read</option><option value="ARCHIVED">Archived</option>
                </select>
              )}
            </div>
            <p className="mt-2 text-sm">{m.message}</p>
          </Card>
        ))}
        {data.length === 0 && <p className="text-sm text-muted-foreground">No messages.</p>}
      </div>
    </div>
  );
}
