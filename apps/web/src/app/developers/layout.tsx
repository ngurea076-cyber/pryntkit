import Link from "next/link";
import type { ReactNode } from "react";

const NAV = [
  { href: "/developers", label: "Guide" },
  { href: "/developers/reference", label: "API reference" },
  { href: "/api/v1/developer/openapi.json", label: "OpenAPI (JSON)" },
  { href: "/dashboard/integrations", label: "Your integrations" },
] as const;

export default function DevelopersLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-10 sm:px-8 lg:grid-cols-[200px_1fr]">
      <aside>
        <nav aria-label="Developer docs" className="flex gap-1 overflow-x-auto lg:sticky lg:top-20 lg:flex-col">
          <p className="hidden px-3 pb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase lg:block">Developers</p>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href as never} className="rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap hover:bg-secondary">
              {n.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
