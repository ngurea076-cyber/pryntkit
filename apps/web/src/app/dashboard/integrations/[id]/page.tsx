import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IntegrationManager, type IntegrationDetail } from "@/components/organizer/integration-manager";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Integration" };

export default async function IntegrationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const returnTo = `/dashboard/integrations/${id}`;
  const [integration, deliveries, tickets, logs, campaigns] = await Promise.all([
    userApi<IntegrationDetail>(`/developer/integrations/${id}`, { returnTo }),
    userApi<{ data: Delivery[] }>(`/developer/integrations/${id}/webhook/deliveries`, { returnTo }),
    userApi<{ data: TicketRow[] }>(`/developer/integrations/${id}/tickets`, { returnTo }),
    userApi<{ data: LogRow[] }>(`/developer/integrations/${id}/verification-logs`, { returnTo }),
    userApi<{ data: { id: string; name: string; environment: string }[] }>("/organizer/campaigns", { returnTo }),
  ]);
  return (
    <IntegrationManager
      integration={integration}
      deliveries={deliveries.data}
      tickets={tickets.data}
      logs={logs.data}
      campaigns={campaigns.data.filter((c) => c.environment === integration.environment)}
    />
  );
}

type Delivery = IntegrationDetailProps["deliveries"][number];
type TicketRow = IntegrationDetailProps["tickets"][number];
type LogRow = IntegrationDetailProps["logs"][number];
type IntegrationDetailProps = Parameters<typeof IntegrationManager>[0];
