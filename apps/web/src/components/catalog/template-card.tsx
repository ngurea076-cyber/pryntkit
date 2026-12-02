import Link from "next/link";
import { formatPrice, type TemplateCard as Card } from "@/lib/catalog";
import { FavoriteButton } from "./favorite-button";

export function TemplateCard({
  template,
  priority,
  favorited,
  href,
}: {
  template: Card;
  /** Defaults to the public template page. */
  href?: string;
  priority?: boolean;
  favorited?: boolean;
}) {
  // Every card is the same size: a fixed-ratio preview panel (the image is positioned inside it, so
  // tall or wide designs can never stretch it) and single-line, truncated text below.
  return (
    <div className="group relative min-w-0">
      <Link
        href={(href ?? `/templates/${template.slug}`) as never}
        className="flex h-full flex-col overflow-hidden rounded-lg border border-transparent bg-surface outline-none transition-colors duration-200 hover:border-border focus-visible:ring-[3px] focus-visible:ring-ring/40"
      >
        <div className="relative aspect-4/5 w-full">
          <div className="absolute inset-3 flex items-center justify-center sm:inset-6">
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG previews are served as static files */}
            <img
              src={template.thumbnailUrl}
              alt={`${template.title} preview`}
              loading={priority ? "eager" : "lazy"}
              className="h-auto max-h-full w-auto max-w-full object-contain shadow-md transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </div>
          {template.access === "premium" && (
            <span className="absolute top-2 left-2 rounded-sm bg-ink px-2 py-0.5 text-[10px] font-medium tracking-wide text-ink-foreground sm:top-3 sm:left-3 sm:text-[11px]">
              PREMIUM
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-start justify-between gap-2 border-t border-black/5 bg-background/60 px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-medium">{template.title}</h3>
            <p className="truncate text-xs text-muted-foreground">
              {template.category.name} · {template.sizeLabel}
            </p>
          </div>
          <span className="shrink-0 text-sm font-medium tabular-nums">{formatPrice(template)}</span>
        </div>
      </Link>
      {favorited !== undefined && (
        <FavoriteButton templateId={template.id} initial={favorited} className="absolute top-2 right-2" />
      )}
    </div>
  );
}

export function TemplateGrid({
  templates,
  priorityCount = 0,
  favoriteIds,
  hrefFor,
}: {
  templates: Card[];
  priorityCount?: number;
  /** When provided (signed-in users), cards show a favourite toggle. */
  favoriteIds?: Set<string>;
  /** Link for each card (defaults to the public template page). */
  hrefFor?: (t: Card) => string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 xl:grid-cols-4">
      {templates.map((t, i) => (
        <TemplateCard key={t.id} template={t} priority={i < priorityCount} favorited={favoriteIds?.has(t.id)} href={hrefFor?.(t)} />
      ))}
    </div>
  );
}
