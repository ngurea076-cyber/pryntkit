import { api } from "./api";
import { publicCache } from "./public-cache";

/** Public catalog types (mirror of the original frontend's shapes). */
export interface TemplateCard {
  id: string;
  slug: string;
  title: string;
  access: "free" | "premium";
  priceCents: number;
  accessDays: number;
  allowGuestDownload: boolean;
  currency: string;
  sizeLabel: string;
  orientation: "portrait" | "landscape" | "square";
  pageCount: number;
  previewUrl: string;
  thumbnailUrl: string;
  dimensions: { width: number; height: number; unit: "mm" | "px" };
  category: { slug: string; name: string };
  publishedAt?: string | null;
  isFeatured?: boolean;
}

import type { TemplateField } from "@pryntkit/design-schema";
export type { TemplateField };

export interface TemplateDetail extends TemplateCard {
  description: string;
  seoTitle: string | null;
  seoDescription: string | null;
  seoKeywords: string | null;
  customizable: boolean;
  tags: string[];
  publishedAt: string | null;
  related: TemplateCard[];
  version: { id: string; version: number; document: unknown; fields: TemplateField[] } | null;
}

export interface CategorySummary {
  slug: string;
  name: string;
  description: string | null;
  templateCount: number;
  coverUrl: string | null;
}

export interface TemplateList {
  data: TemplateCard[];
  facets: { sizes: { value: string; count: number }[] };
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

/** Map the Laravel API card shape into the original frontend shape. */
export function mapCard(r: any): TemplateCard {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    access: String(r.access ?? "FREE").toLowerCase() as "free" | "premium",
    priceCents: r.priceCents ?? 0,
    accessDays: Number(r.accessDays ?? 7),
    allowGuestDownload: Boolean(r.allowGuestDownload),
    currency: r.currency ?? "KES",
    sizeLabel: r.sizeLabel ?? "",
    orientation: String(r.orientation ?? "PORTRAIT").toLowerCase() as TemplateCard["orientation"],
    pageCount: r.pageCount ?? 1,
    previewUrl: r.previewUrl ?? "",
    thumbnailUrl: r.thumbnailUrl ?? r.previewUrl ?? "",
    dimensions: { width: Number(r.width ?? 0), height: Number(r.height ?? 0), unit: String(r.unit ?? "MM").toLowerCase() as "mm" | "px" },
    category: r.category ?? { slug: "", name: "" },
    publishedAt: r.publishedAt ?? null,
    isFeatured: Boolean(r.isFeatured ?? r.is_featured),
  };
}

export async function getCategories(): Promise<CategorySummary[]> {
  return publicCache("catalog:categories", async () => {
    try { return await api.get<CategorySummary[]>("/categories"); } catch { return []; }
  });
}

export async function getFeaturedTemplates(limit = 8): Promise<TemplateCard[]> {
  return publicCache(`catalog:featured:${limit}`, async () => {
    try {
      const rows = await api.get<any[]>(`/templates/featured?limit=${limit}`);
      return rows.map(mapCard);
    } catch { return []; }
  });
}

export async function listTemplates(params: URLSearchParams): Promise<TemplateList> {
  // Featured sort maps to the dedicated endpoint.
  if (params.get("sort") === "featured") {
    const data = await getFeaturedTemplates(Number(params.get("pageSize") ?? 8));
    return { data, facets: { sizes: [] }, pagination: { page: 1, pageSize: data.length, total: data.length, totalPages: 1 } };
  }

  const q = new URLSearchParams();
  for (const [k, v] of params.entries()) {
    if (!v) continue;
    if (k === "pageSize") q.set("perPage", v);
    else if (k === "access") q.set("access", v.toUpperCase());
    else if (k === "sort") q.set("sort", v.replace("-", "_"));
    else q.set(k, v);
  }

  const query = q.toString();
  return publicCache(`catalog:list:${query}`, async () => {
    const res = await api.get<{ data: any[]; facets?: { sizes: { value: string; count: number }[] }; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>(`/templates?${query}`);
    return { data: res.data.map(mapCard), facets: res.facets ?? { sizes: [] }, pagination: res.pagination };
  }, 10_000);
}

export async function getTemplate(slug: string): Promise<TemplateDetail> {
  return publicCache(`catalog:template:${slug}`, async () => {
    const r = await api.get<any>(`/templates/${encodeURIComponent(slug)}`);
    return {
      ...mapCard(r),
      description: r.description ?? "",
      seoTitle: r.seoTitle ?? null,
      seoDescription: r.seoDescription ?? null,
      seoKeywords: r.seoKeywords ?? null,
      customizable: true,
      tags: r.tags ?? [],
      publishedAt: r.publishedAt ?? null,
      related: [],
      version: r.version ?? null,
    };
  }, 60_000);
}

const kes = new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 });

export function formatPrice(card: Pick<TemplateCard, "access" | "priceCents">): string {
  return card.access === "free" ? "Free" : kes.format(card.priceCents / 100);
}

export function formatDimensions({ width, height, unit }: TemplateCard["dimensions"]): string {
  return `${width} × ${height} ${unit}`;
}
