import type { PrismaClient } from "@pryntkit/db";
import { z } from "zod";

export const templateSlug = z
  .string()
  .min(3)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single dashes");

/** URL slug from a title: "Café Drinks Menu — Gold" → "cafe-drinks-menu-gold". */
export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // drop accents
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");
}

/** The template's current slug when `slug` is one of its former URLs, otherwise null. */
export async function redirectedSlug(prisma: Pick<PrismaClient, "templateSlugRedirect">, slug: string): Promise<string | null> {
  const r = await prisma.templateSlugRedirect.findUnique({ where: { slug }, select: { template: { select: { slug: true } } } });
  return r?.template.slug ?? null;
}
