"use client";

import { GroupedNav, type NavEntry } from "@/components/layout/grouped-nav";

const entries: NavEntry[] = [
  { href: "/dashboard", label: "Overview" },
  {
    label: "My work",
    items: [
      { href: "/dashboard/designs", label: "My designs" },
      { href: "/dashboard/shared", label: "Shared with me" },
      { href: "/dashboard/favorites", label: "Favorites" },
      { href: "/dashboard/collections", label: "Collections" },
      { href: "/dashboard/recently-viewed", label: "Recently viewed" },
    ],
  },
  {
    label: "Purchases & payments",
    items: [
      { href: "/dashboard/purchases", label: "Purchases" },
      { href: "/dashboard/payments", label: "Payment history" },
    ],
  },
  {
    label: "Events",
    items: [
      { href: "/dashboard/events", label: "Event posters" },
      { href: "/dashboard/poster-templates", label: "My poster templates" },
      { href: "/dashboard/integrations", label: "Integrations" },
      { href: "/developers", label: "Developer docs" },
    ],
  },
  { href: "/dashboard/settings", label: "Account settings" },
];

export function DashboardNav({ showEvents = true }: { showEvents?: boolean }) {
  const visible = showEvents ? entries : entries.filter((e) => !("items" in e && e.label === "Events"));
  return <GroupedNav entries={visible} storageKey="pryntkit:nav:dashboard" ariaLabel="Dashboard" rootHref="/dashboard" />;
}
