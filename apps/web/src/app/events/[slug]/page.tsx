import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PosterEditor, type PublicCampaign } from "@/components/events/poster-editor";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

async function load(slug: string): Promise<PublicCampaign | null> {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return null;
  const res = await fetch(`${API_URL}/api/v1/events/${slug}`, { cache: "no-store", headers: { Accept: "application/json" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Campaign ${slug} responded ${res.status}`);
  return (await res.json()) as PublicCampaign;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await load((await params).slug);
  // Personal poster pages are never indexed.
  return { title: c ? c.name : "Poster", robots: { index: false, follow: false } };
}

export default async function EventPosterPage({ params }: { params: Promise<{ slug: string }> }) {
  const campaign = await load((await params).slug);
  if (!campaign) notFound();
  return <PosterEditor campaign={campaign} />;
}
