import type { PermissionRequest } from "@pryntkit/auth/permissions";
import { z } from "zod";

/**
 * Admin-editable settings. Each key has a schema (validated on save), a built-in default (used until
 * an admin saves a value) and the permission needed to change it. All are publicly readable.
 */

const slug = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes").max(60);
/** Site path ("/templates") or https URL. */
const link = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v.startsWith("/") ? !v.startsWith("//") : /^https:\/\//.test(v), "Use a site path like /templates or an https:// link");
const imageUrl = link.nullable().default(null);

// ── Print price list ─────────────────────────────────────────────
export const PRINT_ICONS = ["posters", "flyers", "business-cards", "invitations", "certificates", "banners", "menus", "stickers", "other"] as const;

export const printCatalogSchema = z
  .object({
    items: z
      .array(
        z.object({
          id: slug,
          name: z.string().trim().min(1).max(60),
          description: z.string().trim().max(120).default(""),
          icon: z.enum(PRINT_ICONS).default("other"),
          sizes: z.array(z.object({ label: z.string().trim().min(1).max(40), unitPrice: z.number().int().min(0).max(10_000_000) })).min(1).max(12),
          quantities: z.array(z.number().int().min(1).max(100_000)).min(1).max(8),
          minQuantity: z.number().int().min(1).max(100_000),
          templateCategory: slug.nullable().default(null),
          active: z.boolean().default(true),
        }),
      )
      .max(40),
    discounts: z.array(z.object({ minQuantity: z.number().int().min(1).max(100_000), percentOff: z.number().min(0).max(90) })).max(10),
    designFee: z.number().int().min(0).max(1_000_000),
  })
  .refine((c) => new Set(c.items.map((i) => i.id)).size === c.items.length, { message: "Each product needs a unique ID", path: ["items"] });

export const DEFAULT_PRINT_CATALOG: z.infer<typeof printCatalogSchema> = {
  items: [
    { id: "posters", name: "Posters", description: "Events, church services and promotions", icon: "posters", sizes: [{ label: "A4", unitPrice: 60 }, { label: "A3", unitPrice: 150 }, { label: "A2", unitPrice: 450 }, { label: "A1", unitPrice: 900 }], quantities: [10, 25, 50, 100], minQuantity: 1, templateCategory: "posters", active: true },
    { id: "flyers", name: "Flyers", description: "Handouts for shops, salons and services", icon: "flyers", sizes: [{ label: "A6", unitPrice: 10 }, { label: "A5", unitPrice: 15 }, { label: "A4", unitPrice: 25 }], quantities: [100, 250, 500, 1000], minQuantity: 50, templateCategory: "flyers", active: true },
    { id: "business-cards", name: "Business cards", description: "Standard 85 × 55 mm on thick card", icon: "business-cards", sizes: [{ label: "Single-sided", unitPrice: 8 }, { label: "Double-sided", unitPrice: 12 }], quantities: [100, 200, 500, 1000], minQuantity: 100, templateCategory: "business-cards", active: true },
    { id: "invitations", name: "Invitations", description: "Weddings, ruracio, birthdays and more", icon: "invitations", sizes: [{ label: "A6", unitPrice: 40 }, { label: "5 × 7 in", unitPrice: 60 }, { label: "A5", unitPrice: 70 }], quantities: [50, 100, 200, 300], minQuantity: 20, templateCategory: "invitations", active: true },
    { id: "certificates", name: "Certificates", description: "Awards, completion and appreciation", icon: "certificates", sizes: [{ label: "A4", unitPrice: 80 }, { label: "A3", unitPrice: 180 }], quantities: [10, 25, 50, 100], minQuantity: 1, templateCategory: "certificates", active: true },
    { id: "banners", name: "Banners", description: "Roll-up and landscape banners", icon: "banners", sizes: [{ label: "Roll-up 85 × 200 cm", unitPrice: 6500 }, { label: "Landscape 2 × 1 m", unitPrice: 3500 }, { label: "Landscape 3 × 1 m", unitPrice: 5000 }], quantities: [1, 2, 3, 5], minQuantity: 1, templateCategory: "banners", active: true },
    { id: "menus", name: "Menus", description: "Restaurant, café and event menus", icon: "menus", sizes: [{ label: "A4", unitPrice: 120 }, { label: "A3", unitPrice: 220 }], quantities: [5, 10, 20, 50], minQuantity: 1, templateCategory: "menus", active: true },
    { id: "stickers", name: "Stickers & labels", description: "Product labels and branding stickers", icon: "stickers", sizes: [{ label: "5 cm round", unitPrice: 10 }, { label: "A4 sheet", unitPrice: 120 }], quantities: [50, 100, 250, 500], minQuantity: 20, templateCategory: null, active: true },
  ],
  discounts: [
    { minQuantity: 1000, percentOff: 25 },
    { minQuantity: 500, percentOff: 20 },
    { minQuantity: 250, percentOff: 15 },
    { minQuantity: 100, percentOff: 10 },
    { minQuantity: 50, percentOff: 5 },
  ],
  designFee: 1500,
};

// ── Tools menu ───────────────────────────────────────────────────
export const TOOL_ICONS = ["eraser", "sparkles", "image", "wand", "scissors", "palette", "qr", "type", "crop", "layers"] as const;

export const toolsSchema = z.object({
  tools: z
    .array(
      z.object({
        id: slug,
        label: z.string().trim().min(1).max(40),
        description: z.string().trim().max(120).default(""),
        icon: z.enum(TOOL_ICONS).default("sparkles"),
        /** null = "Coming soon" (shown, not clickable). */
        href: link.nullable().default(null),
      }),
    )
    .max(12),
});

export const DEFAULT_TOOLS: z.infer<typeof toolsSchema> = {
  tools: [{ id: "knockout", label: "Knockout", description: "Remove photo backgrounds in one click", icon: "eraser", href: null }],
};

// ── Homepage hero images ─────────────────────────────────────────
export const heroSchema = z.object({
  logo: imageUrl,
  left: imageUrl,
  center: imageUrl,
  right: imageUrl,
  categories: z.array(z.object({
    id: z.enum(["posters", "flyers", "business-cards", "invitations", "social-media", "certificates", "menus", "stickers"]),
    label: z.string().trim().min(1).max(40),
    image: imageUrl,
  })).max(8).default([]),
});
export const DEFAULT_HERO: z.infer<typeof heroSchema> = { logo: null, left: null, center: null, right: null, categories: [] };

export const SETTINGS = {
  "print.catalog": { schema: printCatalogSchema, fallback: DEFAULT_PRINT_CATALOG, permission: { printCatalog: ["manage"] }, readPermission: { printCatalog: ["read"] } },
  "nav.tools": { schema: toolsSchema, fallback: DEFAULT_TOOLS, permission: { campaign: ["manage"] }, readPermission: { campaign: ["read"] } },
  "home.hero": { schema: heroSchema, fallback: DEFAULT_HERO, permission: { campaign: ["manage"] }, readPermission: { campaign: ["read"] } },
} satisfies Record<string, { schema: z.ZodType; fallback: unknown; permission: PermissionRequest; readPermission: PermissionRequest }>;

export type SettingKey = keyof typeof SETTINGS;
export const isSettingKey = (k: string): k is SettingKey => Object.hasOwn(SETTINGS, k);
