import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { getDesigns, type DesignSummary } from "@/lib/dashboard";

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

export function Designs() {
  const [data, setData] = useState<DesignSummary[] | null>(null);
  useEffect(() => {
    getDesigns().then(setData).catch(() => setData([]));
  }, []);

  const rows = data ?? [];

  return (
    <>
      <PageHeading title="My designs" description={data ? `${rows.length} ${rows.length === 1 ? "design" : "designs"}` : undefined} />
      {data === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No designs here yet"
          body="Open a template and choose “Customize this template” to start."
          action={{ href: "/templates?access=free", label: "Browse free templates" }}
        />
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 xl:grid-cols-4">
          {rows.map((d) => (
            <li key={d.id} className="grid gap-3">
              <Link to={`/designs/${d.id}`} className="group grid gap-3">
                <div className="flex aspect-[4/5] items-center justify-center rounded-md bg-surface p-5">
                  <img
                    src={d.previewUrl}
                    alt=""
                    className="max-h-full max-w-full object-contain shadow-md transition-transform group-hover:scale-[1.03]"
                  />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium group-hover:underline">{d.title}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {d.template?.title ?? "Design"} · edited {d.updatedAt ? dateFormat.format(new Date(d.updatedAt)) : "—"}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
