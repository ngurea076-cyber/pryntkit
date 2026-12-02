import { api } from "./api";

export interface Banner {
  id: string;
  title: string;
  body: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  backgroundColor: string;
  textColor: string;
  imageUrl: string | null;
  placement?: string;
}

export type Placement = "ANNOUNCEMENT_BAR" | "HOME_PROMO" | "TEMPLATES_TOP";

/** Active banners for a placement. Never throws: banners must not break pages. */
export async function getBanners(placement: Placement): Promise<Banner[]> {
  try {
    const all = await api.get<Banner[]>("/banners");
    return all.filter((b) => b.placement === placement);
  } catch {
    return [];
  }
}

/** Hex colours only, so inline styles can't carry anything else. */
export function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}
