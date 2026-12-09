import { cn } from "@pryntkit/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { TemplateCard } from "@/components/catalog/template-card";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RecentlyViewedItem } from "@/lib/dashboard";
import { RemoveFromHistory } from "./history-controls";

/** Horizontal, swipeable list of template cards with arrows on wider screens. */
export function RecentlyViewedRow({ items, removable = false, onRemoved }: { items: RecentlyViewedItem[]; removable?: boolean; onRemoved?: () => void }) {
  const { user } = useAuth();
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>();

  useEffect(() => {
    if (!user) {
      setFavoriteIds(undefined);
      return;
    }
    apiFetch<{ data: string[] }>("/me/favorites/ids")
      .then((result) => setFavoriteIds(new Set(result.data)))
      .catch(() => setFavoriteIds(new Set()));
  }, [user]);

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
        {items.map((template, index) => (
          <li key={template.id} className="w-[44%] max-w-52 shrink-0 snap-start sm:w-52">
            <div className="relative h-full">
              <TemplateCard
                template={template}
                priority={index < 2}
                favorited={user ? favoriteIds?.has(template.id) ?? false : undefined}
                shareable={false}
              />
              {removable && (
                <div className={`absolute top-2 rounded-full bg-white/95 shadow-sm backdrop-blur ${user ? "right-12" : "right-2"}`}>
                  <RemoveFromHistory templateId={template.id} title={template.title} onRemoved={onRemoved ?? (() => {})} />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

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
        "absolute top-[38%] hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border bg-white text-primary-text shadow-float transition-opacity hover:bg-secondary sm:flex",
        side === "left" ? "-left-4" : "-right-4",
        hidden && "pointer-events-none opacity-0",
      )}
    >
      <Icon className="size-5" />
    </button>
  );
}
