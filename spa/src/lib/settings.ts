import { api } from "./api";

export const PRINT_ICONS = ["posters", "flyers", "business-cards", "invitations", "certificates", "banners", "menus", "stickers", "other"] as const;
export const TOOL_ICONS = ["eraser", "sparkles", "image", "wand", "scissors", "palette", "qr", "type", "crop", "layers"] as const;

export interface PrintCatalog {
  items: {
    id: string;
    name: string;
    description: string;
    icon: (typeof PRINT_ICONS)[number];
    sizes: { label: string; unitPrice: number }[];
    quantities: number[];
    minQuantity: number;
    templateCategory: string | null;
    active: boolean;
  }[];
  discounts: { minQuantity: number; percentOff: number }[];
  designFee: number;
}

export interface ToolsSetting {
  tools: { id: string; label: string; description: string; icon: (typeof TOOL_ICONS)[number]; href: string | null }[];
}

export interface HeroSetting {
  left: string | null;
  center: string | null;
  right: string | null;
}

interface SettingTypes {
  "print.catalog": PrintCatalog;
  "nav.tools": ToolsSetting;
  "home.hero": HeroSetting;
}

const FALLBACK: SettingTypes = {
  "print.catalog": { items: [], discounts: [], designFee: 0 },
  "nav.tools": { tools: [] },
  "home.hero": { left: null, center: null, right: null },
};

export async function getSetting<K extends keyof SettingTypes>(key: K): Promise<SettingTypes[K]> {
  try {
    const res = await api.get<{ value: SettingTypes[K] }>(`/settings/${key}`);
    return res.value;
  } catch {
    return FALLBACK[key];
  }
}
