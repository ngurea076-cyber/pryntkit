import Link from "next/link";

export const kes = (cents: number) =>
  new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(cents / 100);

export const dateTime = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

export function AdminHeading({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] font-medium">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}

/** GET-form filter bar (works without JavaScript). */
export function FilterForm({
  action,
  q,
  status,
  statuses,
  placeholder,
}: {
  action: string;
  q?: string;
  status?: string;
  statuses: { value: string; label: string }[];
  placeholder: string;
}) {
  return (
    <form action={action} method="get" className="flex flex-wrap gap-2">
      <input
        name="q"
        defaultValue={q}
        placeholder={placeholder}
        maxLength={120}
        className="h-10 min-w-56 flex-1 rounded-md bg-secondary px-3 text-sm outline-none focus:bg-background focus:ring-1 focus:ring-ink/30"
      />
      <select name="status" defaultValue={status ?? ""} className="h-10 rounded-md bg-secondary px-3 text-sm">
        <option value="">All statuses</option>
        {statuses.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <button type="submit" className="h-10 rounded-md bg-ink px-5 text-sm font-medium text-ink-foreground">
        Filter
      </button>
    </form>
  );
}

export function Pager({ base, page, totalPages, params }: { base: string; page: number; totalPages: number; params: Record<string, string | undefined> }) {
  if (totalPages <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1]));
    if (p > 1) sp.set("page", String(p));
    else sp.delete("page");
    const s = sp.toString();
    return (s ? `${base}?${s}` : base) as never;
  };
  return (
    <nav className="flex items-center justify-end gap-3 text-sm" aria-label="Pagination">
      {page > 1 && <Link href={href(page - 1)} className="underline underline-offset-4">Previous</Link>}
      <span className="text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      {page < totalPages && <Link href={href(page + 1)} className="underline underline-offset-4">Next</Link>}
    </nav>
  );
}
