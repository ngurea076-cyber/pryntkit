"use client";

import { GroupedNav, type NavEntry, type NavLink } from "@/components/layout/grouped-nav";

/** Admin sidebar: items the user may see, grouped by `group` (in first-seen order). */
export function AdminNav({ items }: { items: (NavLink & { group?: string })[] }) {
  const entries: NavEntry[] = [];
  for (const item of items) {
    if (!item.group) {
      entries.push({ href: item.href, label: item.label });
      continue;
    }
    const existing = entries.find((e): e is { label: string; items: NavLink[] } => "items" in e && e.label === item.group);
    if (existing) existing.items.push({ href: item.href, label: item.label });
    else entries.push({ label: item.group, items: [{ href: item.href, label: item.label }] });
  }
  return <GroupedNav entries={entries} storageKey="pryntkit:nav:admin" ariaLabel="Admin" rootHref="/admin" heading="Administration" />;
}
