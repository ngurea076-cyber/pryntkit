import Link from "next/link";
import { type Bundle, kes } from "@/lib/bundles";

/** Framed bundle card: up to three template previews fanned out, then title, contents and price. */
export function BundleCard({ bundle: b }: { bundle: Bundle }) {
  const previews = b.templates.slice(0, 3);
  const savingsPct = b.originalPriceCents > 0 ? Math.round((b.savingsCents / b.originalPriceCents) * 100) : 0;

  return (
    <article className="h-full rounded-[1.75rem] border bg-surface/70 p-2">
      <Link href={`/bundles/${b.slug}`} className="group flex h-full flex-col rounded-[1.4rem] border bg-white p-4 transition-shadow hover:shadow-card sm:p-5">
        <div className="bg-brand-gradient-soft relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border">
          {previews.map((t, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- static template preview
            <img
              key={t.id}
              src={t.thumbnailUrl}
              alt=""
              loading="lazy"
              className={
                i === 1
                  ? "relative z-10 max-h-[78%] max-w-[40%] object-contain shadow-lg transition-transform duration-300 group-hover:-translate-y-1"
                  : `max-h-[64%] max-w-[30%] object-contain opacity-95 shadow-md transition-transform duration-300 ${i === 0 ? "-mr-6 -rotate-6 group-hover:-rotate-9" : "-ml-6 rotate-6 group-hover:rotate-9"}`
              }
            />
          ))}
          {savingsPct > 0 && (
            <span className="absolute top-3 left-3 rounded-full bg-success-soft px-3 py-1 text-xs font-medium text-success">Save {savingsPct}%</span>
          )}
        </div>
        <div className="mt-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg leading-snug font-medium group-hover:text-primary">{b.title}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {b.templates.length} templates · {b.accessDays}-day access
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="font-medium tabular-nums">{kes(b.priceCents)}</div>
            {b.savingsCents > 0 && <div className="text-xs text-muted-foreground tabular-nums line-through">{kes(b.originalPriceCents)}</div>}
          </div>
        </div>
      </Link>
    </article>
  );
}
