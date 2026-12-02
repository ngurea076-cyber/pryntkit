import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrganizerBuilder } from "@/components/builder/organizer-builder";
import type { BuilderData } from "@/components/builder/template-builder";
import { userApi } from "@/lib/server-api";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Poster template builder", robots: { index: false } };

/** Event organizers design their own poster templates here (the API only opens their own). */
export default async function DesignStudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireSession(`/design-studio/${id}`);
  const data = await userApi<BuilderData>(`/organizer/my-templates/${id}/builder`, { returnTo: `/design-studio/${id}` });
  return <OrganizerBuilder data={data} />;
}
