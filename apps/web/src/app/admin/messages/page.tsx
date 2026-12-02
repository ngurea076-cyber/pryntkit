import { hasPermission } from "@pryntkit/auth/permissions";
import { Badge } from "@pryntkit/ui/components/primitives";
import type { Metadata } from "next";
import { MessageStatusButtons } from "@/components/admin/admin-actions";
import { AdminHeading, dateTime, FilterForm, Pager } from "@/components/admin/admin-ui";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Contact messages" };

interface Message {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  topic: string;
  message: string;
  status: "NEW" | "READ" | "ARCHIVED";
  createdAt: string;
}

const STATUSES = [
  { value: "NEW", label: "New" },
  { value: "READ", label: "Read" },
  { value: "ARCHIVED", label: "Archived" },
];

export default async function AdminMessagesPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const session = await requireStaff("/admin/messages", { support: ["read"] });
  const sp = await searchParams;
  const status = STATUSES.some((s) => s.value === sp.status) ? sp.status : undefined;
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (sp.page && /^\d+$/.test(sp.page)) params.set("page", sp.page);
  const res = await userApi<{ data: Message[]; pagination: { page: number; totalPages: number; total: number } }>(`/admin/contact-messages?${params.toString()}`);
  const canReply = hasPermission(session.user.role, { support: ["reply"] });

  return (
    <div className="grid gap-6">
      <AdminHeading title="Contact messages" description={`${res.pagination.total} messages from the contact form.`} />
      <form action="/admin/messages" method="get" className="flex gap-2">
        <select name="status" defaultValue={status ?? ""} className="h-10 rounded-md bg-secondary px-3 text-sm">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
        <button type="submit" className="h-10 rounded-md bg-ink px-5 text-sm font-medium text-ink-foreground">Filter</button>
      </form>
      {res.data.length === 0 ? (
        <p className="rounded-md bg-surface py-12 text-center text-sm text-muted-foreground">No messages.</p>
      ) : (
        <ul className="divide-y border-y">
          {res.data.map((m) => (
            <li key={m.id} className="grid gap-2 py-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{m.name}</span>
                  <a href={`mailto:${m.email}`} className="text-sm underline underline-offset-4">{m.email}</a>
                  {m.phone && <a href={`tel:${m.phone.replace(/\s/g, "")}`} className="text-sm text-muted-foreground">{m.phone}</a>}
                  <Badge variant="outline">{m.topic}</Badge>
                  <Badge variant={m.status === "NEW" ? "default" : "secondary"}>{m.status.toLowerCase()}</Badge>
                </div>
                <span className="text-xs text-muted-foreground">{dateTime.format(new Date(m.createdAt))}</span>
              </div>
              <p className="text-sm whitespace-pre-wrap text-foreground/80">{m.message}</p>
              {canReply && <MessageStatusButtons id={m.id} status={m.status} />}
            </li>
          ))}
        </ul>
      )}
      <Pager base="/admin/messages" page={res.pagination.page} totalPages={res.pagination.totalPages} params={{ status }} />
    </div>
  );
}
