import { z } from "zod";

export const TEMPLATE_SORTS = ["featured", "newest", "price_asc", "price_desc"] as const;

const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);

export const listTemplatesQuery = z.object({
  q: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
  category: z.preprocess(emptyToUndefined, z.string().regex(/^[a-z0-9-]{1,80}$/).optional()),
  access: z.preprocess(emptyToUndefined, z.enum(["free", "premium"]).optional()),
  orientation: z.preprocess(emptyToUndefined, z.enum(["portrait", "landscape", "square"]).optional()),
  size: z.preprocess(emptyToUndefined, z.string().trim().max(60).optional()),
  minPrice: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(1_000_000).optional()),
  maxPrice: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(1_000_000).optional()),
  sort: z.preprocess(emptyToUndefined, z.enum(TEMPLATE_SORTS).default("featured")),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(1000).default(1)),
  pageSize: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(48).default(24)),
});
export type ListTemplatesQuery = z.infer<typeof listTemplatesQuery>;

export const featuredQuery = z.object({
  limit: z.coerce.number().int().min(1).max(24).default(8),
});

export const suggestionsQuery = z.object({
  q: z.string().trim().min(2).max(100),
});

export const slugParam = z.string().regex(/^[a-z0-9-]{1,120}$/);
