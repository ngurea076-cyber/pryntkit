import { cn } from "@pryntkit/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { DesignActions } from "@/components/dashboard/design-actions";
import { DesignsToolbar } from "@/components/dashboard/designs-toolbar";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { FolderActions, NewFolderButton } from "@/components/dashboard/folder-actions";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "My designs" };

interface DesignSummary {
  id: string;
  title: string;
  updatedAt: string;
  folderId: string | null;
  template: { slug: string; title: string; access: "free" | "premium"; sizeLabel: string };
  previewSvg: string;
}

interface Folder {
  id: string;
  name: string;
  designCount: number;
}

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

export default async function MyDesignsPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string; q?: string; sort?: string }>;
}) {
  const sp = await searchParams;
  const folder = sp.folder === "none" || /^[0-9a-f-]{36}$/i.test(sp.folder ?? "") ? sp.folder : undefined;
  const sort = ["updated", "created", "title"].includes(sp.sort ?? "") ? sp.sort! : "updated";
  const q = sp.q?.trim().slice(0, 100) || undefined;

  const params = new URLSearchParams({ sort });
  if (folder) params.set("folder", folder);
  if (q) params.set("q", q);

  const [{ data }, folders] = await Promise.all([
    userApi<{ data: DesignSummary[] }>(`/designs?${params.toString()}`, { returnTo: "/dashboard/designs" }),
    userApi<{ data: Folder[]; unfiledCount: number }>("/design-folders"),
  ]);
  const total = folders.data.reduce((n, f) => n + f.designCount, folders.unfiledCount);
  const current = folders.data.find((f) => f.id === folder);
  const linkFor = (f?: string) => {
    const p = new URLSearchParams();
    if (f) p.set("folder", f);
    if (sort !== "updated") p.set("sort", sort);
    const s = p.toString();
    return (s ? `/dashboard/designs?${s}` : "/dashboard/designs") as never;
  };

  return (
    <>
      <PageHeading
        title={current ? current.name : folder === "none" ? "Not in a folder" : "My designs"}
        description={`${data.length} ${data.length === 1 ? "design" : "designs"}${q ? ` matching “${q}”` : ""}`}
      >
        {current && <FolderActions folder={current} />}
      </PageHeading>

      <div className="grid gap-8 lg:grid-cols-[200px_1fr]">
        <nav aria-label="Folders" className="flex gap-1 overflow-x-auto lg:flex-col">
          {[
            { href: linkFor(), label: "All designs", count: total, active: !folder },
            { href: linkFor("none"), label: "Not in a folder", count: folders.unfiledCount, active: folder === "none" },
            ...folders.data.map((f) => ({ href: linkFor(f.id), label: f.name, count: f.designCount, active: folder === f.id })),
          ].map((item) => (
            <Link
              key={item.label + item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm whitespace-nowrap hover:bg-secondary",
                item.active && "bg-secondary font-medium",
              )}
            >
              <span className="truncate">{item.label}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{item.count}</span>
            </Link>
          ))}
          <NewFolderButton />
        </nav>

        <div className="grid content-start gap-6">
          <DesignsToolbar />
          {data.length === 0 ? (
            <EmptyState
              title={q ? "No designs match your search" : "No designs here yet"}
              body={q ? "Try a different word." : "Open a template and choose “Customize this template” to start."}
              action={q ? undefined : { href: "/templates?access=free", label: "Browse free templates" }}
            />
          ) : (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 xl:grid-cols-4">
              {data.map((d) => (
                <li key={d.id} className="grid gap-3">
                  <Link href={`/designs/${d.id}`} className="group grid gap-3">
                    <div className="flex aspect-[4/5] items-center justify-center rounded-md bg-surface p-5">
                      {/* eslint-disable-next-line @next/next/no-img-element -- server-rendered SVG thumbnail (img context cannot run scripts) */}
                      <img
                        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(d.previewSvg)}`}
                        alt=""
                        className="max-h-full max-w-full object-contain shadow-md transition-transform group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium group-hover:underline">{d.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {d.template.sizeLabel} · edited {dateFormat.format(new Date(d.updatedAt))}
                      </div>
                    </div>
                  </Link>
                  <DesignActions id={d.id} title={d.title} folderId={d.folderId} folders={folders.data} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
