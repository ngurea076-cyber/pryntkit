/** URL slug from a title (same rules as the API): "Café Menu & Drinks" → "cafe-menu-and-drinks". */
export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");
}

/** Light clean-up while typing (keeps a trailing dash so "gala-" can become "gala-night"); use slugify on blur. */
export function slugInput(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+/, "").slice(0, 100);
}
