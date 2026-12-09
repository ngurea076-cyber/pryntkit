import { cn } from "@pryntkit/ui/lib/utils";
import { Link } from "react-router-dom";
import type { CategorySummary } from "@/lib/catalog";

/** Soft pink tints, cycled across the tiles (tile background, stacked back card). */
const TINTS = [
  { tile: "bg-[#fff0f7]", back: "bg-[#f9c6df]" },
  { tile: "bg-[#fff5fa]", back: "bg-[#f5b5d5]" },
  { tile: "bg-[#fdeaf3]", back: "bg-[#f2acd0]" },
] as const;

/** Category tiles: name on the left, a tilted cover with a stacked back card on the right. */
export function CategoryTiles({ categories }: { categories: CategorySummary[] }) {
  return (
    <ul className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 lg:gap-5">
      {categories.map((c, i) => {
        const tint = TINTS[i % TINTS.length]!;
        return (
          <li key={c.slug} className="min-w-0">
            <Link
              to={`/templates?category=${c.slug}`}
              aria-label={`${c.name} (${c.templateCount} ${c.templateCount === 1 ? "template" : "templates"})`}
              className={cn(
                "group relative flex h-24 min-w-0 items-center overflow-hidden rounded-lg px-4 transition-shadow hover:shadow-card sm:h-28 sm:px-6 lg:h-32",
                tint.tile,
              )}
            >
              <span className="relative z-10 line-clamp-2 max-w-[48%] text-[13px] leading-tight font-semibold text-foreground sm:text-lg">{c.name}</span>
              <span aria-hidden className="absolute top-4 right-3 bottom-0 w-[46%] sm:top-5 sm:right-5 sm:w-[42%]">
                <span className={cn("absolute top-3 right-6 h-[120%] w-[78%] -rotate-[10deg] rounded-[5px] transition-transform duration-300 group-hover:-rotate-[13deg]", tint.back)} />
                <span className="absolute top-0 right-0 flex h-[125%] w-[82%] rotate-[4deg] items-start justify-center overflow-hidden rounded-[5px] bg-white shadow-[0_10px_24px_-10px_rgb(11_27_63/0.35)] transition-transform duration-300 group-hover:-translate-y-1 group-hover:rotate-[2deg]">
                  {c.coverUrl && <img src={c.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover object-top" />}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
