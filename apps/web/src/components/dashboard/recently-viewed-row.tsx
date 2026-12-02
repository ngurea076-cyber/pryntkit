"use client";

import { cn } from "@pryntkit/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RecentlyViewedItem } from "@/lib/dashboard-types";
import { RemoveFromHistory } from "./history-controls";

const kes = new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 });
/** Same as lib/catalog formatPrice (that module is server-only). */
const formatPrice = (t: Pick<RecentlyViewedItem, "access" | "priceCents">) => (t.access === "free" ? "Free" : kes.format(t.priceCents / 100));
const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

/**
 * Horizontal, swipeable carousel of recently viewed templates with arrow buttons on wider screens.
 * `removable` adds a remove button to each card (full history page).
 */
export function RecentlyViewedRow({ items, removable = false }: { items: RecentlyViewedItem[]; removable?: boolean }) {
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const update = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [update, items.length]);

  const scrollBy = (dir: -1 | 1) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <div className="relative">
      <ul
        ref={track}
        onScroll={update}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
        aria-label="Recently viewed templates"
      >
        {items.map((t) => (
          <li key={t.id} className="w-[44%] max-w-52 shrink-0 snap-start sm:w-52">
            <div className="group relative h-full rounded-[1.4rem] border bg-surface/70 p-1.5">
              <Link href={`/templates/${t.slug}`} className="flex h-full flex-col rounded-[1.1rem] border bg-white p-2.5 transition-shadow hover:shadow-card">
                <div className="bg-brand-gradient-soft relative aspect-4/5 overflow-hidden rounded-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element -- static template preview */}
                  <img
                    src={t.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 m-auto max-h-[82%] max-w-[82%] object-contain shadow-md transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                </div>
                <div className="mt-3 min-w-0 px-0.5">
                  <p className="truncate text-sm font-medium group-hover:text-primary">{t.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatPrice(t)} · {dateFormat.format(new Date(t.lastViewedAt))}
                  </p>
                </div>
              </Link>
              {removable && (
                <div className="absolute top-3 right-3 rounded-full bg-white/90 shadow-sm backdrop-blur">
                  <RemoveFromHistory templateId={t.id} title={t.title} />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {/* Arrows (wider screens; phones swipe). */}
      {!(edges.start && edges.end) && (
        <>
          <ArrowButton side="left" hidden={edges.start} onClick={() => scrollBy(-1)} />
          <ArrowButton side="right" hidden={edges.end} onClick={() => scrollBy(1)} />
        </>
      )}
    </div>
  );
}

function ArrowButton({ side, hidden, onClick }: { side: "left" | "right"; hidden: boolean; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Scroll back" : "Scroll for more"}
      tabIndex={hidden ? -1 : 0}
      className={cn(
        "absolute top-[38%] hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border bg-white text-primary shadow-float transition-opacity hover:bg-secondary sm:flex",
        side === "left" ? "-left-4" : "-right-4",
        hidden && "pointer-events-none opacity-0",
      )}
    >
      <Icon className="size-5" />
    </button>
  );
}
