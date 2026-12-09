import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  LayoutTemplate,
  MoreHorizontal,
  Plus,
  Plug,
  Printer,
  Settings2,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@pryntkit/ui/lib/utils";

type DashboardItem = { href: string; label: string; icon: LucideIcon };
type DashboardGroup = { label: string; items: DashboardItem[] };

export const dashboardNavGroups: DashboardGroup[] = [
  {
    label: "Campaigns",
    items: [
      { href: "/dashboard/events", label: "Event posters", icon: CalendarDays },
      { href: "/dashboard/poster-templates", label: "Templates", icon: LayoutTemplate },
    ],
  },
  {
    label: "My purchases",
    items: [
      { href: "/dashboard/purchases", label: "Purchase history", icon: ShoppingBag },
      { href: "/dashboard/print-orders", label: "Print orders", icon: Printer },
    ],
  },
  {
    label: "Settings",
    items: [
      { href: "/dashboard/settings", label: "Account", icon: UserRound },
      { href: "/dashboard/integrations", label: "API Integrations", icon: Plug },
    ],
  },
];

export function DashboardNav() {
  const { pathname } = useLocation();
  const [purchasesOpen, setPurchasesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isActive = (href: string) => href === "/dashboard"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
  const itemClass = (active: boolean) => cn(
    "flex h-9 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors duration-200",
    active ? "bg-secondary text-primary" : "text-muted-foreground hover:bg-white hover:text-foreground",
  );

  return (
    <nav aria-label="Dashboard" className="hidden lg:grid lg:gap-5">
      <Link to="/dashboard/designs" aria-current={isActive("/dashboard/designs") ? "page" : undefined} className={itemClass(isActive("/dashboard/designs"))}>
        <FolderOpen className="size-[17px]" strokeWidth={1.8} aria-hidden />
        My designs
      </Link>

      <section className="grid gap-1">
        <h2 className="px-3 pb-1 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground/70 uppercase">Campaigns</h2>
        {dashboardNavGroups[0].items.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return <Link key={href} to={href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
            <Icon className="size-[17px]" strokeWidth={1.8} aria-hidden />
            {label}
          </Link>;
        })}
      </section>

      <section className="grid gap-1">
        <button
          type="button"
          aria-expanded={purchasesOpen}
          onClick={() => setPurchasesOpen((open) => !open)}
          className={cn(itemClass(purchasesOpen || isActive("/dashboard/purchases") || isActive("/dashboard/print-orders")), "w-full justify-between")}
        >
          <span className="flex items-center gap-3"><ShoppingBag className="size-[17px]" strokeWidth={1.8} aria-hidden />My purchases</span>
          {purchasesOpen ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
        </button>
        {purchasesOpen && (
          <div className="ml-4 grid gap-1 border-l border-border/70 pl-2">
            {dashboardNavGroups[1].items.map(({ href, label, icon: Icon }) => {
              const active = isActive(href);
              return <Link key={href} to={href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
                <Icon className="size-[17px]" strokeWidth={1.8} aria-hidden />{label}
              </Link>;
            })}
          </div>
        )}
      </section>

      <section className="grid gap-1">
        <button
          type="button"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
          className={cn(itemClass(settingsOpen || isActive("/dashboard/settings") || isActive("/dashboard/integrations")), "w-full justify-between")}
        >
          <span className="flex items-center gap-3"><Settings2 className="size-[17px]" strokeWidth={1.8} aria-hidden />Settings</span>
          {settingsOpen ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
        </button>
        {settingsOpen && (
          <div className="ml-4 grid gap-1 border-l border-border/70 pl-2">
            {dashboardNavGroups[2].items.map(({ href, label, icon: Icon }) => {
              const active = isActive(href);
              return <Link key={href} to={href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
                <Icon className="size-[17px]" strokeWidth={1.8} aria-hidden />{label}
              </Link>;
            })}
          </div>
        )}
      </section>
    </nav>
  );
}

export function MobileDashboardNav() {
  const { pathname } = useLocation();
  const activeTab = pathname === "/templates" || pathname.startsWith("/templates/")
    ? "create"
    : pathname.startsWith("/builder/") || pathname.startsWith("/design-studio/")
      ? "create"
    : pathname === "/dashboard/designs" || pathname.startsWith("/dashboard/designs/")
      ? "designs"
      : pathname.startsWith("/dashboard/")
        ? "more"
        : null;
  const designsActive = activeTab === "designs";
  const createActive = activeTab === "create";
  const moreActive = activeTab === "more";

  return (
      <div className="fixed inset-x-0 bottom-0 z-50 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:hidden">
        <nav aria-label="Mobile dashboard" className="relative mx-auto grid max-w-[19rem] grid-cols-3 items-center gap-0.5 rounded-full border border-border/80 bg-white/95 p-1.5 shadow-[0_8px_32px_rgba(15,23,42,.14)] backdrop-blur-xl">
          <Link
            to="/dashboard/designs"
            aria-current={designsActive ? "page" : undefined}
            aria-label="My designs"
            className={cn(
              "flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold transition-all duration-200 ease-in-out",
              designsActive ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <FolderOpen className="size-4" strokeWidth={1.9} aria-hidden />
            <span aria-hidden="true" className={cn("inline-block overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-in-out", designsActive ? "max-w-20 opacity-100" : "max-w-0 opacity-0")}>My designs</span>
          </Link>
          <Link
            to="/templates"
            aria-label="Create a design"
            aria-current={createActive ? "page" : undefined}
            className={cn(
              "flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold transition-all duration-200 ease-in-out",
              createActive ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <Plus className="size-4" strokeWidth={2.1} aria-hidden />
            <span aria-hidden="true" className={cn("inline-block overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-in-out", createActive ? "max-w-20 opacity-100" : "max-w-0 opacity-0")}>Create</span>
          </Link>
          <Link
            to="/dashboard/more"
            aria-label="More dashboard pages"
            aria-current={moreActive ? "page" : undefined}
            className={cn(
              "flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold transition-all duration-200 ease-in-out",
              moreActive ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <MoreHorizontal className="size-[18px]" strokeWidth={2} aria-hidden />
            <span aria-hidden="true" className={cn("inline-block overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-in-out", moreActive ? "max-w-20 opacity-100" : "max-w-0 opacity-0")}>More</span>
          </Link>
        </nav>
      </div>
  );
}
