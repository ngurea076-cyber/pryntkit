import type { MetadataRoute } from "next";
import { getPosts } from "@/lib/blog";
import { getCategories, listTemplates, type TemplateCard } from "@/lib/catalog";

export const revalidate = 3600;

const STATIC_PATHS = [
  "",
  "/templates",
  "/bundles",
  "/offers",
  "/about",
  "/blog",
  "/how-it-works",
  "/pricing",
  "/printing",
  "/delivery",
  "/faqs",
  "/contact",
  "/terms",
  "/privacy",
  "/refunds",
];

async function allTemplates(): Promise<TemplateCard[]> {
  const out: TemplateCard[] = [];
  for (let page = 1; page <= 200; page++) {
    const res = await listTemplates(new URLSearchParams({ page: String(page), pageSize: "48", sort: "newest" }));
    out.push(...res.data);
    if (page >= res.pagination.totalPages) break;
  }
  return out;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const [categories, templates, posts] = await Promise.all([getCategories(), allTemplates(), getPosts()]);

  return [
    ...posts.map((p) => ({ url: `${base}/blog/${p.slug}`, lastModified: new Date(p.date), changeFrequency: "monthly" as const, priority: 0.5 })),
    ...STATIC_PATHS.map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : ["/terms", "/privacy", "/refunds"].includes(p) ? 0.2 : 0.6 })),
    ...categories
      .filter((c) => c.templateCount > 0)
      .map((c) => ({ url: `${base}/templates?category=${c.slug}`, changeFrequency: "daily" as const, priority: 0.8 })),
    // Image entries help previews show up in Google Images ("wedding invitation card design", …).
    ...templates.map((t) => ({
      url: `${base}/templates/${t.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
      images: [new URL(t.thumbnailUrl.includes(".svg") ? `/api/v1/templates/${t.slug}/preview.jpg` : t.thumbnailUrl, base).toString()],
    })),
  ];
}
