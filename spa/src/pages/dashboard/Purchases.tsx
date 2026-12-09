import { Badge } from "@pryntkit/ui/components/primitives";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { getEntitlements, type EntitlementRow } from "@/lib/dashboard";
import { RowSkeletons } from "@/components/loading/skeletons";

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

function List({ rows }: { rows: EntitlementRow[] }) {
  return (
    <ul className="divide-y border-y">
      {rows.map((r) => (
        <li key={r.templateId} className="flex items-center gap-4 py-4">
          <div className="relative flex size-16 shrink-0 items-center justify-center rounded-md bg-surface p-2">
            <img src={r.template.previewUrl} alt="" className="max-h-full max-w-full object-contain" />
            <span className={`absolute -top-2 -right-2 rounded-full px-2 py-1 text-[10px] font-semibold shadow-sm ${r.active ? "bg-amber-100 text-amber-900" : "bg-slate-200 text-slate-700"}`}>
              {r.active
                ? `${Math.max(1, Math.ceil((new Date(r.expiresAt).getTime() - Date.now()) / 86_400_000))}d left`
                : "Expired"}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <Link to={`/templates/${r.template.slug}`} className="block truncate font-medium hover:underline">
              {r.template.title}
            </Link>
            <p className="text-xs text-muted-foreground">
              {r.active ? "Access until" : "Access ended"} {dateFormat.format(new Date(r.expiresAt))}
              {r.source === "BUNDLE" && " · from a bundle"}
            </p>
          </div>
          {r.active ? (
            <Badge variant="success">Active</Badge>
          ) : (
            <Link to={`/templates/${r.template.slug}`} className="text-sm underline underline-offset-4">
              Renew
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Purchases() {
  const [data, setData] = useState<EntitlementRow[] | null>(null);
  useEffect(() => {
    getEntitlements().then(setData).catch(() => setData([]));
  }, []);

  const rows = data ?? [];
  const active = rows.filter((r) => r.active);
  const expired = rows.filter((r) => !r.active);

  return (
    <>
      <PageHeading title="Purchases" description="Premium templates you can edit and download." />
      {data === null ? (
        <RowSkeletons count={4} />
      ) : rows.length === 0 ? (
        <EmptyState title="No purchases yet" body="Premium templates you buy appear here with their access dates." action={{ href: "/templates?access=premium", label: "Browse premium templates" }} />
      ) : (
        <div className="grid gap-10">
          {active.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-lg font-medium">Active access</h2>
              <List rows={active} />
            </section>
          )}
          {expired.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-lg font-medium">Expired</h2>
              <p className="text-sm text-muted-foreground">Your saved designs are kept. Renew to edit and download again.</p>
              <List rows={expired} />
            </section>
          )}
        </div>
      )}
    </>
  );
}
