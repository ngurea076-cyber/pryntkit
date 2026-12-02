import type { TemplateCard } from "./catalog";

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

export interface CollectionDetail {
  id: string;
  name: string;
  description: string | null;
  templates: TemplateCard[];
}
