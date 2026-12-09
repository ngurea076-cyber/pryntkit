import { api } from "./api";
import { publicCache } from "./public-cache";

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
  actionType?: "BUTTON" | "COPY_CODE" | "NONE";
  couponCode?: string | null;
  audience?: "ALL_USERS" | "NEW_USERS" | "EXISTING_USERS" | "NO_PURCHASES" | "HAS_PURCHASED";
  audienceDays?: number;
  impressions?: number;
  clicks?: number;
  conversionRate?: number;
}

export type Placement = "ANNOUNCEMENT_BAR" | "HOME_PROMO" | "TEMPLATES_TOP" | "DASHBOARD";

/** Active banners for a placement. Never throws: banners must not break pages. */
export async function getBanners(placement: Placement): Promise<Banner[]> {
  return publicCache(`banners:${placement}`, async () => {
    try {
      const all = await publicCache("banners:all", () => api.get<Banner[]>("/banners"));
      return all.filter((b) => b.placement === placement);
    } catch { return []; }
  });
}

/** Dashboard offers are filtered by the server against the signed-in user's account. */
export async function getDashboardBanners(userId?: string): Promise<Banner[]> {
  const cacheKey = userId ? `pryntkit:dashboard-banners:v1:${userId}` : null;
  try {
    const banners = (await api.get<Banner[]>("/me/dashboard-banners")).slice(0, 3);
    try { if (cacheKey) localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), banners })); } catch { /* optional offline cache */ }
    return banners;
  } catch {
    try {
      if (!cacheKey) return [];
      const cache = JSON.parse(localStorage.getItem(cacheKey) ?? "null") as { savedAt?: number; banners?: Banner[] } | null;
      // Keep the last server-filtered offers available during short API outages.
      return cache && Date.now() - (cache.savedAt ?? 0) < 7 * 24 * 60 * 60 * 1000 && Array.isArray(cache.banners) ? cache.banners.slice(0, 3) : [];
    } catch { return []; }
  }
}

export function trackBannerEvent(bannerId: string, event: "impression" | "click"): void {
  if (event === "impression") {
    const key = `pryntkit:banner-view:${bannerId}:${new Date().toISOString().slice(0, 10)}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch { /* still attempt analytics without storage */ }
  }
  void api.post(`/banners/${encodeURIComponent(bannerId)}/events`, { event }).catch(() => {});
}

/** Hex colours only, so inline styles can't carry anything else. */
export function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}
