import {
  CalendarDays,
  Clock3,
  CreditCard,
  FolderHeart,
  FolderOpen,
  Heart,
  Home,
  LayoutTemplate,
  Plug,
  Settings2,
  Share2,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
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
    <>
      <nav aria-label="Dashboard" className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
        <div className="flex w-max gap-1.5">
          {links.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                to={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-sm font-medium transition-colors",
                  active ? "bg-primary text-primary-foreground" : "bg-white text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>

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
    </>
  );
}
