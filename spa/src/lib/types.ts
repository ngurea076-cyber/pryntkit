export interface TemplateCardData {
  id: string;
  slug: string;
  title: string;
  previewUrl: string;
  thumbnailKey: string | null;
  access: "FREE" | "PREMIUM";
  priceCents: number;
  currency: string;
  sizeLabel: string;
  orientation: string;
  category: { slug: string; name: string } | null;
}

export interface CategorySummary {
  slug: string;
  name: string;
  description: string | null;
  templateCount: number;
  coverUrl: string | null;
}

import type { TemplateField } from "@pryntkit/design-schema";
export type { TemplateField };

export interface TemplateDetail extends TemplateCardData {
  description: string;
  pageCount: number;
  tags: string[];
  version: { id: string; version: number; document: unknown; fields: TemplateField[] } | null;
}

export interface BlogCard {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  coverUrl: string | null;
  publishedAt: string | null;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; lastPage: number; total: number };
}
