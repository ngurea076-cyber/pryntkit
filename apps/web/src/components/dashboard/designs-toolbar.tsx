"use client";

import { Input } from "@pryntkit/ui/components/input";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/** Search + sort for the designs list (URL-driven so the server renders results). */
export function DesignsToolbar() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [pending, startTransition] = useTransition();

  const push = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const s = next.toString();
    startTransition(() => router.replace((s ? `${pathname}?${s}` : pathname) as never, { scroll: false }));
  };

  // Debounced search.
  useEffect(() => {
    if (q === (params.get("q") ?? "")) return;
    const t = setTimeout(() => push({ q: q.trim() }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- push depends on current params
  }, [q]);

  return (
    <div className="flex flex-wrap items-center gap-3" aria-busy={pending}>
      <div className="relative min-w-56 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input aria-label="Search designs" placeholder="Search designs" className="pl-9" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
      </div>
      <select
        aria-label="Sort designs"
        className="h-10 rounded-md bg-secondary px-3 text-sm"
        value={params.get("sort") ?? "updated"}
        onChange={(e) => push({ sort: e.target.value === "updated" ? "" : e.target.value })}
      >
        <option value="updated">Last edited</option>
        <option value="created">Newest</option>
        <option value="title">Name</option>
      </select>
    </div>
  );
}
