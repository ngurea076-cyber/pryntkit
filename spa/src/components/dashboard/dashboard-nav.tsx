import {
  CalendarDays,
  Clock3,
  CreditCard,
  FolderHeart,
  FolderOpen,
  Heart,
  Home,
  LayoutTemplate,
  MoreHorizontal,
  Plus,
  Plug,
  Settings2,
  Share2,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@pryntkit/ui/lib/utils";

type DashboardItem = { href: string; label: string; icon: LucideIcon };
type DashboardGroup = { label: string; creatorOnly?: boolean; items: DashboardItem[] };

const groups: DashboardGroup[] = [
  {
    label: "Workspace",
    items: [{ href: "/dashboard", label: "Home", icon: Home }],
  },
  {
    label: "Your work",
    items: [
      { href: "/dashboard/designs", label: "My designs", icon: FolderOpen },
      { href: "/dashboard/shared", label: "Shared with me", icon: Share2 },
      { href: "/dashboard/favorites", label: "Favorites", icon: Heart },
      { href: "/dashboard/collections", label: "Collections", icon: FolderHeart },
      { href: "/dashboard/recently-viewed", label: "Recently viewed", icon: Clock3 },
    ],
  },
  {
    label: "Purchases",
    items: [
      { href: "/dashboard/purchases", label: "My purchases", icon: ShoppingBag },
      { href: "/dashboard/payments", label: "Payment history", icon: CreditCard },
    ],
  },
  {
    label: "Creator tools",
    creatorOnly: true,
    items: [
      { href: "/dashboard/events", label: "Event posters", icon: CalendarDays },
      { href: "/dashboard/poster-templates", label: "Poster templates", icon: LayoutTemplate },
      { href: "/dashboard/integrations", label: "Integrations", icon: Plug },
      { href: "/developers", label: "Developer docs", icon: Sparkles },
    ],
  },
  {
    label: "Account",
    items: [{ href: "/dashboard/settings", label: "Settings", icon: Settings2 }],
  },
];

export function DashboardNav({ showEvents = true }: { showEvents?: boolean }) {
  const { pathname } = useLocation();
  const visibleGroups = groups.filter((group) => !group.creatorOnly || showEvents);
  const links = visibleGroups.flatMap((group) => group.items);

  const isActive = (href: string) => href === "/dashboard"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav aria-label="Dashboard" className="hidden lg:grid lg:gap-6">
        {visibleGroups.map((group) => (
          <section key={group.label} className="grid gap-1">
            <h2 className="px-3 pb-1 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground/80 uppercase">
              {group.label}
            </h2>
            {group.items.map(({ href, label, icon: Icon }) => {
              const active = isActive(href);
              return (
                <Link
                  key={href}
                  to={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors",
                    active ? "bg-secondary text-primary" : "text-muted-foreground hover:bg-white hover:text-foreground",
                  )}
                >
                  <Icon className="size-[17px]" strokeWidth={1.8} aria-hidden />
                  {label}
                </Link>
              );
            })}
          </section>
        ))}
    </nav>
  );
}

export function MobileDashboardNav({ showEvents = true }: { showEvents?: boolean }) {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const visibleGroups = groups.filter((group) => !group.creatorOnly || showEvents);
  const moreLinks = visibleGroups.flatMap((group) => group.items).filter((item) => item.href !== "/dashboard/designs");
  const designsActive = pathname === "/dashboard/designs" || pathname.startsWith("/dashboard/designs/");
  const moreActive = !designsActive && pathname.startsWith("/dashboard");

  return (
    <>
      {moreOpen && <button type="button" aria-label="Close navigation menu" onClick={() => setMoreOpen(false)} className="fixed inset-0 z-40 bg-black/10 lg:hidden" />}
      <div className="fixed inset-x-0 bottom-0 z-50 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:hidden">
        <nav aria-label="Mobile dashboard" className="relative mx-auto grid max-w-md grid-cols-3 items-center gap-1 rounded-[1.35rem] border border-border/80 bg-white/95 p-2 shadow-[0_8px_32px_rgba(15,23,42,.14)] backdrop-blur-xl">
          <Link
            to="/dashboard/designs"
            aria-current={designsActive ? "page" : undefined}
            aria-label="My designs"
            className={cn(
              "flex h-12 items-center justify-center gap-2 rounded-full px-2 text-xs font-semibold transition-colors",
              designsActive ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <FolderOpen className="size-[19px]" strokeWidth={1.9} aria-hidden />
            <span>My designs</span>
          </Link>
          <Link
            to="/templates"
            aria-label="Create a design"
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            <Plus className="size-5" strokeWidth={2.1} aria-hidden />
            <span>Create</span>
          </Link>
          <button
            type="button"
            aria-label="More dashboard pages"
            aria-expanded={moreOpen}
            aria-controls="dashboard-more-menu"
            onClick={() => setMoreOpen((open) => !open)}
            className={cn(
              "flex h-12 items-center justify-center gap-2 rounded-full px-2 text-xs font-semibold transition-colors",
              moreActive || moreOpen ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <MoreHorizontal className="size-[21px]" strokeWidth={2} aria-hidden />
            <span>More</span>
          </button>
          {moreOpen && (
            <div id="dashboard-more-menu" className="absolute right-0 bottom-[calc(100%+0.75rem)] max-h-[min(65vh,28rem)] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-border bg-white p-2 shadow-[0_12px_40px_rgba(15,23,42,.18)]">
              <p className="px-3 pb-2 pt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">More in your workspace</p>
              <div className="grid gap-1">
                {moreLinks.map(({ href, label, icon: Icon }) => {
                  const active = href === "/dashboard"
                    ? pathname === href
                    : pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <Link
                      key={href}
                      to={href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMoreOpen(false)}
                      className={cn(
                        "flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium",
                        active ? "bg-secondary text-primary" : "text-foreground hover:bg-secondary/70",
                      )}
                    >
                      <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden />
                      {label}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </nav>
      </div>
    </>
  );
}
