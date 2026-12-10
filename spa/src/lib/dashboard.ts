import { api } from "./api";
import { mapCard, type TemplateCard } from "./catalog";

export interface RecentlyViewedItem extends TemplateCard {
  lastViewedAt: string;
  viewCount: number;
}

export interface CollectionSummary {
  id: string;
  name: string;
  description: string | null;
  updatedAt: string;
  itemCount: number;
  previews: string[];
}

export type SharedCard = TemplateCard & {
  permission: "VIEW" | "USE";
  shareCreatedAt: string | null;
  shareExpiresAt: string | null;
};

export interface EntitlementRow {
  templateId: string;
  template: { slug: string; title: string; previewUrl: string; sizeLabel: string };
  expiresAt: string;
  active: boolean;
  source: "PURCHASE" | "BUNDLE" | "ADMIN_GRANT";
}

export async function getFavorites(): Promise<TemplateCard[]> {
  const res = await api.get<any>("/me/favorites");
  const rows = Array.isArray(res) ? res : (res.data ?? []);
  return rows.map(mapCard);
}

export async function getRecentlyViewed(): Promise<RecentlyViewedItem[]> {
  const res = await api.get<any>("/me/recently-viewed");
  const rows = Array.isArray(res) ? res : (res.data ?? []);
  return rows.map((r: any) => ({ ...mapCard(r), lastViewedAt: r.lastViewedAt ?? r.last_viewed_at ?? new Date().toISOString(), viewCount: r.viewCount ?? 1 }));
}

export async function getPreferences(): Promise<{ recentlyViewedEnabled: boolean }> {
  try {
    return await api.get<{ recentlyViewedEnabled: boolean }>("/me/preferences");
  } catch {
    return { recentlyViewedEnabled: true };
  }
}

export async function getCollections(): Promise<CollectionSummary[]> {
  const res = await api.get<{ data: any[] }>("/collections");
  return (res.data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description ?? null,
    updatedAt: c.updatedAt ?? "",
    itemCount: c.itemCount ?? 0,
    previews: c.previews ?? [],
  }));
}

export interface CollectionDetail {
  id: string;
  name: string;
  description: string | null;
  templates: TemplateCard[];
}

export async function getCollection(id: string): Promise<CollectionDetail> {
  const c = await api.get<any>(`/collections/${id}`);
  return {
    id: c.id,
    name: c.name,
    description: c.description ?? null,
    templates: (c.templates ?? []).map(mapCard),
  };
}

export async function getShared(): Promise<{ data: SharedCard[]; verificationRequired: boolean }> {
  const res = await api.get<any>("/me/shared-templates");
  if (!Array.isArray(res) && res?.verificationRequired) return { data: [], verificationRequired: true };
  const rows = Array.isArray(res) ? res : (res.data ?? []);
  return {
    data: rows.map((r: any) => ({
      ...mapCard(r),
      permission: r.permission ?? "VIEW",
      shareCreatedAt: r.shareCreatedAt ?? null,
      shareExpiresAt: r.shareExpiresAt ?? null,
    })),
    verificationRequired: false,
  };
}

export async function getEntitlements(): Promise<EntitlementRow[]> {
  const res = await api.get<any>("/me/entitlements");
  const rows = Array.isArray(res) ? res : (res.data ?? []);
  const now = Date.now();
  return rows.map((r: any) => ({
    templateId: r.templateId,
    template: r.template ?? { slug: "", title: "Template", previewUrl: "/placeholder.svg", sizeLabel: "" },
    expiresAt: r.expiresAt,
    active: r.active ?? new Date(r.expiresAt).getTime() > now,
    source: r.source ?? "PURCHASE",
  }));
}

export interface DesignSummary {
  id: string;
  slug: string;
  templateId: string;
  expiryLabel?: string;
  title: string;
  updatedAt: string;
  template: { slug: string; title: string; access: "free" | "premium"; sizeLabel: string } | null;
  previewUrl: string;
}

export async function getDesigns(): Promise<DesignSummary[]> {
  const res = await api.get<any>("/me/designs");
  const rows = Array.isArray(res) ? res : (res.data ?? []);
  return rows.map((d: any) => ({
    id: d.id,
    slug: d.slug ?? d.id,
      templateId: d.templateId ?? d.template_id ?? "",
    title: d.title,
    updatedAt: d.updatedAt ?? d.updated_at ?? "",
    template: d.template
      ? {
          slug: d.template.slug,
          title: d.template.title,
          access: String(d.template.access ?? "FREE").toLowerCase() as "free" | "premium",
          sizeLabel: d.template.sizeLabel ?? d.template.size_label ?? "",
        }
      : null,
    previewUrl: d.previewUrl ?? d.template?.previewUrl ?? "/placeholder.svg",
  }));
}

export interface OrderRow {
  id: string;
  kind: string;
  status: string;
  totalCents: number;
  currency: string;
  createdAt: string;
  paidAt: string | null;
  paymentReference: string | null;
  paymentStatus: string | null;
}

export async function getOrders(): Promise<OrderRow[]> {
  const res = await api.get<any>("/me/orders");
  const rows = Array.isArray(res) ? res : (res.data ?? []);
  return rows.map((o: any) => ({
    id: o.id,
    kind: o.kind,
    status: o.status,
    totalCents: o.totalCents ?? 0,
    currency: o.currency ?? "KES",
    createdAt: o.createdAt ?? "",
    paidAt: o.paidAt ?? null,
    paymentReference: o.paymentReference ?? null,
    paymentStatus: o.paymentStatus ?? null,
  }));
}
