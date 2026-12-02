import type { ReactNode } from "react";

/** Centered, readable single-column layout for information and policy pages. */
export function InfoPage({
  eyebrow,
  title,
  intro,
  updated,
  children,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <article className="mx-auto max-w-3xl px-5 py-16 sm:py-24">
      <header className="mb-12 grid gap-3 text-center">
        {eyebrow && <p className="text-xs font-medium tracking-[0.25em] text-muted-foreground uppercase">{eyebrow}</p>}
        <h1 className="text-4xl font-medium sm:text-[40px]">{title}</h1>
        {intro && <p className="mx-auto max-w-xl text-[15px] text-foreground/80">{intro}</p>}
        {updated && <p className="text-xs text-muted-foreground">Last updated {updated}</p>}
      </header>
      <div className="grid gap-5 text-[15px] leading-7 text-foreground/80 [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-medium [&_h2]:text-foreground [&_h3]:mt-4 [&_h3]:font-medium [&_h3]:text-foreground [&_li]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_strong]:font-medium [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2">
        {children}
      </div>
    </article>
  );
}

export function FaqList({ items }: { items: { q: string; a: ReactNode }[] }) {
  return (
    <div className="divide-y border-y">
      {items.map((item) => (
        <details key={item.q} className="group py-5 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 font-medium text-foreground">
            {item.q}
            <span aria-hidden className="text-xl leading-none transition-transform group-open:rotate-45">
              +
            </span>
          </summary>
          <div className="mt-3 text-[15px] leading-7 text-foreground/80">{item.a}</div>
        </details>
      ))}
    </div>
  );
}
