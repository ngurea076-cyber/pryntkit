import { api, apiUrl } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { can } from "../../lib/permissions";
import { Card, Spinner } from "../../components/ui";
import { AdminHeading, useResource } from "./shared";

interface Message {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  type: "ENQUIRY" | "REQUEST" | "COMPLAINT" | null;
  subject: string;
  topic: string;
  message: string;
  status: string;
  createdAt: string;
  attachmentUrl: string | null;
}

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
      <AdminHeading title="Support & contact messages" description="Customer enquiries, requests, complaints, and website contact messages." />
      <div className="grid gap-3">
        {data.map((item) => (
          <Card key={item.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  {item.type && <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${item.type === "COMPLAINT" ? "bg-rose-50 text-rose-700" : "bg-sky-50 text-sky-700"}`}>{item.type}</span>}
                  <p className="font-medium">{item.subject || item.topic}</p>
                </div>
                <p className="text-sm">{item.name}</p>
                <p className="text-xs text-muted-foreground">
                  <a href={`mailto:${item.email}`} className="hover:text-primary-text hover:underline">{item.email}</a>
                  {item.phone ? ` · ${item.phone}` : ""} · {new Date(item.createdAt).toLocaleString()}
                </p>
              </div>
              {canReply && (
                <select value={item.status} onChange={(event) => void setStatus(item.id, event.target.value)} aria-label={`Status for ${item.subject || item.topic}`} className="rounded-lg border border-border px-2 py-1 text-xs">
                  <option value="NEW">New</option><option value="READ">Read</option><option value="ARCHIVED">Archived</option>
                </select>
              )}
            </div>
            <p className="mt-3 rounded-md bg-surface p-3 text-sm whitespace-pre-wrap">{item.message}</p>
            {item.attachmentUrl && (
              <a href={apiUrl(`/admin/contact-messages/${item.id}/attachment`)} target="_blank" rel="noreferrer" className="mt-3 inline-flex max-w-full items-center gap-3 rounded-md border p-2 text-sm font-medium text-primary-text hover:bg-surface hover:underline">
                <img src={apiUrl(`/admin/contact-messages/${item.id}/attachment`)} alt={`Image attached to ${item.subject || item.topic}`} className="size-20 shrink-0 rounded border object-cover" />
                <span>View attached image</span>
              </a>
            )}
          </Card>
        ))}
        {data.length === 0 && <p className="text-sm text-muted-foreground">No messages.</p>}
      </div>
    </div>
  );
}
