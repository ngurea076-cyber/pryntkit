"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/dashboard", label: "All" },
  { href: "/dashboard/designs", label: "My designs" },
  { href: "/dashboard/favorites", label: "Favourites" },
  { href: "/dashboard/shared", label: "Share with me" },
] as const;

export function DashboardWorkTabs() {
  const pathname = usePathname();

  return (
    <nav aria-label="Your templates" className="-mx-4 overflow-x-auto border-b border-border/70 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="flex w-max gap-5">
        {tabs.map((tab) => {
          const active = pathname === tab.href || (tab.href !== "/dashboard" && pathname.indexOf(tab.href + "/") === 0);
          return (
            <Link
              key={tab.href}
              href={tab.href as never}
              aria-current={active ? "page" : undefined}

              className={`whitespace-nowrap border-b-2 px-1 py-3 text-sm font-medium transition-colors ${active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}