import { Badge } from "@pryntkit/ui/components/primitives";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { NewIntegrationForm } from "@/components/organizer/new-integration-form";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Integrations & ticket access" };

interface Row {
  id: string;
  name: string;
  status: string;
  environment: "LIVE" | "SANDBOX";
  integrationType: string;
  webhookUrl: string | null;
  _count: { tickets: number; credentials: number };
}

const TYPE: Record<string, string> = { TICKET_SYNC: "Ticket sync", VERIFICATION_API: "Verification API", HYBRID: "Verification API + sync" };

export default async function IntegrationsPage() {
  const { data } = await userApi<{ data: Row[] }>("/developer/integrations", { returnTo: "/dashboard/integrations" });
  return (
    <>
      <PageHeading title="Integrations & ticket access" description="Connect your ticketing system so only verified ticket holders can create restricted posters.">
        <Link href="/developers" className="text-sm underline underline-offset-4">
          Developer docs
        </Link>
      </PageHeading>
      <div className="grid gap-8">
        <NewIntegrationForm />
        {data.length === 0 ? (
          <EmptyState title="No integrations yet" body="Start with a sandbox integration: you get a test key, free watermarked test posters, and nothing is charged." />
        ) : (
          <ul className="divide-y border-y">
            {data.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <Link href={`/dashboard/integrations/${i.id}`} className="font-medium hover:underline">
                    {i.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {TYPE[i.integrationType]} · {i._count.tickets} tickets · {i._count.credentials} active {i._count.credentials === 1 ? "key" : "keys"}
                    {i.webhookUrl ? " · webhooks on" : ""}
                  </p>
                </div>
                {i.environment === "SANDBOX" && <Badge variant="outline">Sandbox</Badge>}
                <Badge variant={i.status === "ACTIVE" ? "success" : "secondary"}>{i.status.toLowerCase()}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
