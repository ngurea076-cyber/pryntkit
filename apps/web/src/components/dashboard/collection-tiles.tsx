import Link from "next/link";
import type { CollectionSummary } from "@/lib/dashboard-types";

export function CollectionTiles({ collections }: { collections: CollectionSummary[] }) {
  return (
    <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {collections.map((c) => (
        <li key={c.id}>
          <Link href={`/dashboard/collections/${c.id}`} className="group grid gap-3">
            <div className="grid aspect-square grid-cols-2 grid-rows-2 gap-1 overflow-hidden rounded-md bg-surface p-1">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex items-center justify-center bg-background/60 p-2">
                  {c.previews[i] && (
                    // eslint-disable-next-line @next/next/no-img-element -- static SVG preview
                    <img src={c.previews[i]} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
                  )}
                </div>
              ))}
            </div>
            <div>
              <div className="text-sm font-medium group-hover:underline">{c.name}</div>
              <div className="text-xs text-muted-foreground">
                {c.itemCount} {c.itemCount === 1 ? "template" : "templates"}
              </div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
