import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ClaimGuestDraft, GuestEditor, type GuestTemplate } from "@/components/editor/guest-editor";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Customize template", robots: { index: false } };

const API_URL = process.env.API_URL ?? "http://localhost:4000";

/**
 * Free templates: anyone can edit here without an account; downloading needs sign-in.
 * Premium templates always go back to the template page, where access is bought first.
 */
export default async function GuestEditPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const res = await fetch(`${API_URL}/api/v1/templates/${encodeURIComponent(slug)}/editor`, {
    next: { revalidate: 30 },
    headers: { Accept: "application/json" },
  });
  if (res.status === 403) redirect(`/templates/${encodeURIComponent(slug)}` as never);
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.ok) throw new Error(`Template editor unavailable (${res.status})`);
  const data = (await res.json()) as GuestTemplate;

  if (await getSession()) return <ClaimGuestDraft templateId={data.template.id} slug={data.template.slug} />;
  return <GuestEditor data={data} />;
}
