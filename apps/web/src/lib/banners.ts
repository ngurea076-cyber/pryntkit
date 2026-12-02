import "server-only";

export interface Banner {
  id: string;
  title: string;
  body: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  backgroundColor: string;
  textColor: string;
  imageUrl: string | null;
}

export type Placement = "ANNOUNCEMENT_BAR" | "HOME_PROMO" | "TEMPLATES_TOP";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

/** Active banners for a placement. Never throws: banners must not break pages. */
export async function getBanners(placement: Placement): Promise<Banner[]> {
  try {
    const res = await fetch(`${API_URL}/api/v1/banners?placement=${placement}`, { next: { revalidate: 30, tags: ["banners"] } });
    if (!res.ok) return [];
    return ((await res.json()) as { data: Banner[] }).data;
  } catch {
    return [];
  }
}

/** Hex colours only (validated by the API too), so inline styles can't carry anything else. */
export function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}
