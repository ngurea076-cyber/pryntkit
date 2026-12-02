import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CampaignManager, type CampaignDetail } from "@/components/organizer/campaign-manager";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Event poster campaign" };

export default async function EventCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const returnTo = `/dashboard/events/${id}`;
  const [campaign, integrations, groups, activity, participants] = await Promise.all([
    userApi<CampaignDetail>(`/organizer/campaigns/${id}`, { returnTo }),
    userApi<{ data: { id: string; name: string; environment: string; status: string; integrationType: string }[] }>("/developer/integrations", { returnTo }),
    userApi<{ id: string; name: string; onePosterPerTicket: boolean }[]>("/organizer/campaign-groups", { returnTo }),
    userApi<{ data: { id: string; action: string; outcome: string; reasonCode: string; externalTicketId: string | null; createdAt: string }[]; summary: { outcome: string; reasonCode: string; count: number }[] }>(
      `/organizer/campaigns/${id}/activity`,
      { returnTo },
    ),
    userApi<{ data: { id: string; source: string; status: string; renderCount: number; createdAt: string; finalizedAt: string | null; renderError: string | null; ticket: { externalTicketId: string; ticket: { categoryName: string | null; status: string } } | null }[] }>(
      `/organizer/campaigns/${id}/participants`,
      { returnTo },
    ),
  ]);
  return (
    <CampaignManager
      campaign={campaign}
      integrations={integrations.data.filter((i) => i.environment === campaign.environment && i.status !== "REVOKED")}
      groups={groups}
      activity={activity}
      participants={participants.data}
    />
  );
}
