import "server-only";

/**
 * Blog articles, managed in Admin → Blog and served by the API (published articles only).
 * Body text format: paragraphs separated by blank lines; "## " heading, "- " bullet, "> " pull quote.
 */
export interface BlogPost {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  /** ISO date (YYYY-MM-DD) the article was published. */
  date: string;
  image?: string;
  /** Body as lines: "## " heading, "- " bullet, "> " pull quote, anything else a paragraph. */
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

const API_URL = process.env.API_URL ?? "http://localhost:4000";

/** Splits stored body text into renderable lines (bullet blocks keep one line per bullet). */
export function bodyLines(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const lines = block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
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

/** Published articles, newest first (empty if the API is unavailable). */
export async function getPosts(): Promise<BlogPost[]> {
  try {
    const res = await fetch(`${API_URL}/api/v1/blog`, { next: { revalidate: 30, tags: ["blog"] } });
    if (!res.ok) return [];
    return ((await res.json()) as { data: ApiPost[] }).data.map(toPost);
  } catch {
    return [];
  }
}

export async function getPost(slug: string): Promise<BlogPost | null> {
  const res = await fetch(`${API_URL}/api/v1/blog/${encodeURIComponent(slug)}`, { next: { revalidate: 30, tags: ["blog"] } });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Blog API responded ${res.status}`);
  return toPost((await res.json()) as ApiPost);
}

export const categorySlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

/** Categories in use, with post counts (alphabetical). */
export function blogCategories(posts: BlogPost[]): { name: string; slug: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of posts) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, slug: categorySlug(name), count })).sort((a, b) => a.name.localeCompare(b.name));
}

export const formatPostDate = (iso: string) =>
  new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(new Date(`${iso}T12:00:00Z`));
