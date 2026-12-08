import { Link } from "react-router-dom";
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
  const isNew = !!template.publishedAt && Date.now() - new Date(template.publishedAt).getTime() < 14 * 24 * 60 * 60 * 1000;
  const badge = isNew ? "NEW" : template.isFeatured ? "POPULAR" : template.access === "premium" ? "PREMIUM" : null;
  // Every card is the same size: a fixed-ratio preview panel (the image is positioned inside it, so
  // tall or wide designs can never stretch it) and single-line, truncated text below.
  return (
    <div className="group relative min-w-0">
      <Link
        to={href ?? `/templates/${template.slug}`}
        className="flex h-full flex-col overflow-hidden rounded-[18px] border border-[#edf0f5] bg-white outline-none transition-all duration-200 hover:-translate-y-0.5 hover:border-[#dce5f0] hover:shadow-[0_10px_28px_rgba(23,51,82,.08)] focus-visible:ring-[3px] focus-visible:ring-ring/40"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#f0f6fb]">
          <div className="absolute inset-3 flex items-center justify-center sm:inset-4">
            <img
              src={template.thumbnailUrl}
              alt={`${template.title} preview`}
              loading={priority ? "eager" : "lazy"}
              className="h-auto max-h-full w-auto max-w-full object-contain transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </div>
          {badge && (
            <span className={`absolute top-2 left-2 rounded-full px-2.5 py-1 text-[9px] font-bold tracking-wide shadow-sm sm:top-3 sm:left-3 sm:text-[10px] ${badge === "NEW" ? "bg-[#e7f7ee] text-[#20814b]" : badge === "POPULAR" ? "bg-[#fff2df] text-[#a65d00]" : "bg-slate-900 text-white"}`}>
              {badge}
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-start justify-between gap-2 px-3.5 pb-3.5 pt-3 sm:px-4">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[13px] font-semibold leading-5 text-[#1d2734] sm:text-sm">{template.title}</h3>
            <p className="mt-1 truncate text-[11px] text-muted-foreground sm:text-xs">{template.category.name} <span className="text-slate-300">·</span> ({template.sizeLabel || "Custom size"})</p>
          </div>
        </div>
      </Link>
      {favorited !== undefined && (
        <FavoriteButton templateId={template.id} initial={favorited} className="absolute right-2 top-2 size-8 border border-white/80 bg-white/95 text-slate-500 shadow-sm hover:text-rose-500 sm:right-3 sm:top-3" />
      )}
      <span className="pointer-events-none absolute bottom-3.5 right-3.5 text-xs font-bold tabular-nums text-[#1c2837] sm:right-4">{formatPrice(template)}</span>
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
