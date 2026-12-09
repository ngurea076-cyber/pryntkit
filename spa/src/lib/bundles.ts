import { api } from "./api";
import { mapCard, type TemplateCard } from "./catalog";
import { publicCache } from "./public-cache";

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

function mapBundle(b: any): Bundle {
  return {
    id: b.id,
    slug: b.slug,
    title: b.title,
    description: b.description,
    coverUrl: b.coverUrl ?? null,
    priceCents: b.priceCents ?? 0,
    originalPriceCents: b.originalPriceCents ?? 0,
    savingsCents: b.savingsCents ?? 0,
    accessDays: b.accessDays ?? 0,
    templates: (b.templates ?? []).map(mapCard),
  };
}

export async function getBundles(): Promise<Bundle[]> {
  return publicCache("bundles:list", async () => {
    const res = await api.get<{ data: any[] }>("/bundles");
    return res.data.map(mapBundle);
  });
}

export async function getBundle(slug: string): Promise<Bundle> {
  return mapBundle(await api.get<any>(`/bundles/${encodeURIComponent(slug)}`));
}

export const kes = (cents: number) =>
  new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(cents / 100);
