"use client";

import { cn } from "@pryntkit/ui/lib/utils";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";

export interface NavLink {
  href: string;
  label: string;
}
export type NavEntry = NavLink | { label: string; items: NavLink[] };

const isGroup = (e: NavEntry): e is { label: string; items: NavLink[] } => "items" in e;

/**
 * Sidebar with collapsible groups. The group holding the current page starts open; every group
 * opens and closes with its button, and the choice is remembered per sidebar.
 */
export function GroupedNav({ entries, storageKey, ariaLabel, rootHref, heading }: { entries: NavEntry[]; storageKey: string; ariaLabel: string; rootHref: string; heading?: string }) {
  const pathname = usePathname();
  const baseId = useId();
  const isActive = (href: string) => (href === rootHref ? pathname === rootHref : pathname === href || pathname.startsWith(`${href}/`));
  const [open, setOpen] = useState<Record<string, boolean>>({});

  // Remembered state is read after mount (the server render can't know it).
  useEffect(() => {
    try {
      setOpen(JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<string, boolean>);
    } catch {
      /* ignore unreadable storage */
    }
  }, [storageKey]);

  // Arriving in a section (e.g. from a link) opens its group, even if it was collapsed before.
  useEffect(() => {
    const current = entries.find((e) => isGroup(e) && e.items.some((it) => isActive(it.href)));
    if (current) setOpen((prev) => (prev[current.label] === false ? { ...prev, [current.label]: true } : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on navigation only
  }, [pathname]);

  const toggle = (label: string, now: boolean) =>
    setOpen((prev) => {
      const next = { ...prev, [label]: !now };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* storage may be unavailable */
      }
      return next;
    });

  const link = (item: NavLink, nested = false) => {
    const active = isActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href as never}
        aria-current={active ? "page" : undefined}
        className={cn("block rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary", nested && "pl-7 font-normal", active && "bg-secondary font-medium")}
      >
        {item.label}
      </Link>
    );
  };

  return (
    <nav aria-label={ariaLabel} className="grid content-start gap-0.5">
      {heading && <p className="hidden px-3 pb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase lg:block">{heading}</p>}
      {entries.map((entry, i) => {
        if (!isGroup(entry)) return link(entry);
        const containsActive = entry.items.some((it) => isActive(it.href));
        // The user's choice wins; otherwise only the current section is open.
        const expanded = open[entry.label] ?? containsActive;
        const panelId = `${baseId}-group-${i}`;
        return (
          <div key={entry.label} className="grid gap-0.5">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => toggle(entry.label, expanded)}
              className={cn(
                "flex items-center justify-between rounded-md px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-secondary",
                !containsActive && "text-muted-foreground",
              )}
            >
              {entry.label}
              <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")} aria-hidden />
            </button>
            <div id={panelId} hidden={!expanded} className="grid gap-0.5">
              {entry.items.map((it) => link(it, true))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
