import "server-only";
import { notFound } from "next/navigation";

/** Public catalog types (mirror of the API's response shapes). */
export interface TemplateCard {
  id: string;
  slug: string;
  title: string;
  access: "free" | "premium";
  priceCents: number;
  currency: string;
  sizeLabel: string;
  orientation: "portrait" | "landscape" | "square";
  pageCount: number;
  previewUrl: string;
  /** Uploaded 1:1 listing thumbnail, or the design preview when there is none. */
  thumbnailUrl: string;
  dimensions: { width: number; height: number; unit: "mm" | "px" };
  category: { slug: string; name: string };
}

export interface TemplateDetail extends TemplateCard {
  description: string;
  customizable: boolean;
  tags: string[];
  publishedAt: string | null;
  related: TemplateCard[];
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

const API_URL = process.env.API_URL ?? "http://localhost:4000";

class CatalogUnavailableError extends Error {}

/** Server-side fetch of public catalog endpoints (no user cookies are forwarded). */
async function catalogFetch<T>(path: string, revalidate = 30): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1${path}`, { next: { revalidate }, headers: { Accept: "application/json" } });
  } catch (error) {
    throw new CatalogUnavailableError(`Catalog API unreachable: ${(error as Error).message}`);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new CatalogUnavailableError(`Catalog API responded ${res.status} for ${path}`);
  return (await res.json()) as T;
}

export async function getCategories(): Promise<CategorySummary[]> {
  return (await catalogFetch<CategorySummary[]>("/categories", 60)) ?? [];
}

export async function getFeaturedTemplates(limit = 8): Promise<TemplateCard[]> {
  return (await catalogFetch<{ data: TemplateCard[] }>(`/templates/featured?limit=${limit}`, 60))?.data ?? [];
}

export async function listTemplates(params: URLSearchParams): Promise<TemplateList> {
  const result = await catalogFetch<TemplateList>(`/templates?${params.toString()}`);
  if (!result) throw new CatalogUnavailableError("Template list unavailable");
  return result;
}

export async function getTemplate(slug: string): Promise<TemplateDetail> {
  const result = await catalogFetch<TemplateDetail>(`/templates/${encodeURIComponent(slug)}`, 60);
  if (!result) notFound();
  return result;
}

const kes = new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 });

export function formatPrice(card: Pick<TemplateCard, "access" | "priceCents">): string {
  return card.access === "free" ? "Free" : kes.format(card.priceCents / 100);
}

export function formatDimensions({ width, height, unit }: TemplateCard["dimensions"]): string {
  return `${width} × ${height} ${unit}`;
}
