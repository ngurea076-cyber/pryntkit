import { Link } from "react-router-dom";
import { useState } from "react";
import { Share2 } from "lucide-react";
import { formatPrice, type TemplateCard as Card } from "@/lib/catalog";
import { FavoriteButton } from "./favorite-button";

export function TemplateCard({
  template,
  priority,
  favorited,
  href,
  shareable = true,
}: {
  template: Card;
  /** Defaults to the public template page. */
  href?: string;
  priority?: boolean;
  favorited?: boolean;
  shareable?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const isNew = !!template.publishedAt && Date.now() - new Date(template.publishedAt).getTime() < 14 * 24 * 60 * 60 * 1000;
  const badge = isNew ? "NEW" : template.isFeatured ? "POPULAR" : template.access === "premium" ? "PREMIUM" : null;
  const cardHref = href ?? (template.access === "free" ? `/templates/${template.slug}/edit` : `/templates/${template.slug}?purchase=1`);
  // Keep portrait cards consistent and give the footer separate rows for title, size and price.
  return (
    <div className="group relative min-w-0">
      <div className="flex h-full flex-col overflow-hidden rounded-[5px] border border-[#edf0f5] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#dce5f0] hover:shadow-[0_10px_28px_rgba(23,51,82,.08)]">
        <Link to={cardHref} aria-label={`Open ${template.title}`} className="block outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/40">
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#f0f6fb]">
          <div className="absolute inset-3 flex items-center justify-center sm:inset-4">
            <img
              src={template.thumbnailUrl}
              alt={`${template.title} preview`}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              fetchPriority={priority ? "high" : "auto"}
              className="h-auto max-h-full w-auto max-w-full object-contain transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </div>
          {badge && (
            <span className={`absolute top-2 left-2 rounded-full px-2.5 py-1 text-[9px] font-bold tracking-wide shadow-sm sm:top-3 sm:left-3 sm:text-[10px] ${badge === "NEW" ? "bg-[#e7f7ee] text-[#20814b]" : badge === "POPULAR" ? "bg-[#fff2df] text-[#a65d00]" : "bg-slate-900 text-white"}`}>
              {badge}
            </span>
          )}
        </div>
        </Link>
        <div className="grid min-w-0 flex-1 content-between gap-0 px-3.5 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-start gap-1">
            <Link to={cardHref} className="min-w-0 flex-1 outline-none focus-visible:text-primary-text">
              <h3 className="line-clamp-2 h-9 overflow-hidden text-[13px] font-semibold leading-[18px] text-[#1d2734] sm:text-sm">{template.title}</h3>
            </Link>
            {shareable && <button
              type="button"
              aria-label={copied ? "Template link copied" : `Share ${template.title}`}
              title={copied ? "Link copied" : "Share template"}
              onClick={async (event) => {
                event.preventDefault();
                event.stopPropagation();
                const url = new URL(`/templates/${encodeURIComponent(template.slug)}`, window.location.origin).toString();
                try {
                  if (navigator.share) {
                    await navigator.share({ title: template.title, text: template.title, url });
                  } else {
                    await navigator.clipboard.writeText(url);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  }
                } catch (error) {
                  if (error instanceof Error && error.name === "AbortError") return;
                  try {
                    await navigator.clipboard.writeText(url);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  } catch {
                    window.prompt("Copy this template link", url);
                  }
                }
              }}
              className="-mr-1 grid size-7 shrink-0 place-items-center rounded-full text-slate-500 transition-colors hover:bg-primary/10 hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            ><Share2 className="size-4" aria-hidden /></button>}
          </div>
          <div className="flex min-w-0 items-center justify-between gap-1">
            <p className="min-w-0 truncate text-[11px] text-muted-foreground sm:text-xs">({template.sizeLabel || "Custom size"})</p>
            <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#1c2837] sm:text-xs">{formatPrice(template)}</span>
          </div>
        </div>
      </div>
      {favorited !== undefined && (
        <FavoriteButton templateId={template.id} initial={favorited} className="absolute right-2 top-2 size-8 border border-white/80 bg-white/95 text-slate-500 shadow-sm hover:text-rose-500 sm:right-3 sm:top-3" />
      )}
    </div>
  );
}

export function TemplateGrid({
  templates,
  priorityCount = 0,
  favoriteIds,
  hrefFor,
  shareable = true,
}: {
  templates: Card[];
  priorityCount?: number;
  /** When provided (signed-in users), cards show a favourite toggle. */
  favoriteIds?: Set<string>;
  /** Link for each card (defaults to the public template page). */
  hrefFor?: (t: Card) => string;
  shareable?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 xl:grid-cols-4">
      {templates.map((t, i) => (
        <TemplateCard key={t.id} template={t} priority={i < priorityCount} favorited={favoriteIds?.has(t.id)} href={hrefFor?.(t)} shareable={shareable} />
      ))}
    </div>
  );
}
