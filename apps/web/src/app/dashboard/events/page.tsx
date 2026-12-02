import { Badge } from "@pryntkit/ui/components/primitives";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { NewCampaignForm } from "@/components/organizer/new-campaign-form";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Event posters" };

interface Row {
  id: string;
  name: string;
  status: string;
  environment: "LIVE" | "SANDBOX";
  capacity: number;
  usedCount: number;
  accessMode: string;
  template: { title: string };
  group: { name: string } | null;
}

const MODE: Record<string, string> = {
  PUBLIC: "Anyone with the link",
  TICKET_REQUIRED: "Ticket holders",
  CATEGORY_RESTRICTED: "Ticket categories",
  ALLOWLIST_RESTRICTED: "Approved tickets",
};

export default async function EventCampaignsPage() {
  const [{ data }, templates] = await Promise.all([
    userApi<{ data: Row[] }>("/organizer/campaigns", { returnTo: "/dashboard/events" }),
    userApi<{ id: string; title: string; sizeLabel: string; own: boolean }[]>("/organizer/templates", { returnTo: "/dashboard/events" }),
  ]);
  return (
    <>
      <PageHeading title="Event posters" description="Let attendees create “I will be attending” posters from your template — for everyone with a link, or only for verified ticket holders.">
        <Link href="/dashboard/integrations" className="text-sm underline underline-offset-4">
          Integrations & ticket access
        </Link>
      </PageHeading>
      <div className="grid gap-8">
        <NewCampaignForm templates={templates} />
        {data.length === 0 ? (
          <EmptyState title="No campaigns yet" body="Create a campaign from one of our templates, then share its link or connect your ticketing system." />
        ) : (
          <ul className="divide-y border-y">
            {data.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <Link href={`/dashboard/events/${c.id}`} className="font-medium hover:underline">
                    {c.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {c.template.title} · {MODE[c.accessMode] ?? c.accessMode}
                    {c.group && ` · ${c.group.name}`}
                  </p>
                </div>
                <p className="text-sm tabular-nums text-muted-foreground">
                  {c.usedCount} / {c.capacity} posters
                </p>
                {c.environment === "SANDBOX" && <Badge variant="outline">Sandbox</Badge>}
                <Badge variant={c.status === "ACTIVE" ? "success" : "secondary"}>{c.status.toLowerCase()}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
