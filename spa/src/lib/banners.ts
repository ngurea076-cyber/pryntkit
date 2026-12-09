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
export async function getDashboardBanners(): Promise<Banner[]> {
  try {
    return (await api.get<Banner[]>("/me/dashboard-banners")).slice(0, 3);
  } catch {
    return [];
  }
}

/** Hex colours only, so inline styles can't carry anything else. */
export function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}
