import { api } from "./api";

/**
 * Blog articles (published only). Body text: paragraphs separated by blank lines;
 * "## " heading, "- " bullet, "> " pull quote.
 */
export interface BlogPost {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  date: string;
  image?: string;
  body: string[];
}

interface ApiPost {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  coverUrl: string | null;
  publishedAt: string | null;
  body?: string;
}

/** Splits stored body text into renderable lines (bullet blocks keep one line per bullet). */
export function bodyLines(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0) return [];
      if (lines.every((l) => l.startsWith("- "))) return lines;
      return [lines.join(" ")];
    });
}

const toPost = (p: ApiPost): BlogPost => ({
  slug: p.slug,
  title: p.title,
  excerpt: p.excerpt,
  category: p.category,
  date: (p.publishedAt ?? new Date().toISOString()).slice(0, 10),
  image: p.coverUrl ?? undefined,
  body: p.body ? bodyLines(p.body) : [],
});

export async function getPosts(): Promise<BlogPost[]> {
  try {
    const res = await api.get<{ data: ApiPost[] }>("/blog");
    return res.data.map(toPost);
  } catch {
    return [];
  }
}

export async function getPost(slug: string): Promise<BlogPost | null> {
  try {
    return toPost(await api.get<ApiPost>(`/blog/${encodeURIComponent(slug)}`));
  } catch {
    return null;
  }
}

export const categorySlug = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export function blogCategories(posts: BlogPost[]): { name: string; slug: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of posts) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, slug: categorySlug(name), count })).sort((a, b) => a.name.localeCompare(b.name));
}

export const formatPostDate = (iso: string) =>
  new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(new Date(`${iso}T12:00:00Z`));
