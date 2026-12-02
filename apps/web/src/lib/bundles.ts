import "server-only";
import { notFound } from "next/navigation";
import type { TemplateCard } from "./catalog";

export interface Bundle {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverUrl: string | null;
  priceCents: number;
  originalPriceCents: number;
  savingsCents: number;
  accessDays: number;
  templates: TemplateCard[];
}

const API_URL = process.env.API_URL ?? "http://localhost:4000";

export async function getBundles(): Promise<Bundle[]> {
  const res = await fetch(`${API_URL}/api/v1/bundles`, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error(`Bundles API responded ${res.status}`);
  return ((await res.json()) as { data: Bundle[] }).data;
}

export async function getBundle(slug: string): Promise<Bundle> {
  const res = await fetch(`${API_URL}/api/v1/bundles/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.ok) throw new Error(`Bundle API responded ${res.status}`);
  return (await res.json()) as Bundle;
}

export const kes = (cents: number) =>
  new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(cents / 100);
