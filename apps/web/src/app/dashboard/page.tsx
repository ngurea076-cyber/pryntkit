import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import type { Metadata } from "next";
import Link from "next/link";
import { TemplateGrid } from "@/components/catalog/template-card";
import { BundleCard } from "@/components/catalog/bundle-card";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { RecentlyViewedRow } from "@/components/dashboard/recently-viewed-row";
import { listTemplates, type TemplateCard } from "@/lib/catalog";
import type { RecentlyViewedItem } from "@/lib/dashboard-types";
import { userApi } from "@/lib/server-api";
import { getSession } from "@/lib/session";
import { getBundles } from "@/lib/bundles";

export const metadata: Metadata = { title: "Dashboard" };

function SectionHeader({ title, href }: { title: string; href: string }) {
  return (
    <div className="mb-4 flex items-end justify-between">
      <h2 className="text-lg font-medium">{title}</h2>
      <Link href={href as never} className="text-sm underline underline-offset-4">
        View all
      </Link>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ verified?: string }> }) {
  const [{ verified }, session, recent, favorites, bundles, templates] = await Promise.all([
    searchParams,
    getSession(),
    userApi<{ data: RecentlyViewedItem[] }>("/me/recently-viewed"),
    userApi<{ data: TemplateCard[] }>("/me/favorites"),
    getBundles().catch(() => []),
    listTemplates(new URLSearchParams({ pageSize: "48" })),
  ]);
  const firstName = session?.user.name.split(" ")[0] ?? "there";
  const favoriteIds = new Set(favorites.data.map((f) => f.id));

  return (
    <div className="grid gap-14">
      <PageHeading title={`Hello, ${firstName}`} description="Pick up where you left off." />
      {verified === "1" && (
        <Alert variant="success">
          <AlertDescription>Your email address is verified. Welcome to PryntKit!</AlertDescription>
        </Alert>
      )}

      <section>
        <SectionHeader title="All templates" href="/templates" />
        {templates.data.length ? <TemplateGrid templates={templates.data} favoriteIds={favoriteIds} priorityCount={8} /> : <EmptyState title="No templates available" body="There are no published templates to show right now." />}
      </section>

      <section>
        <SectionHeader title="Continue browsing" href="/dashboard/recently-viewed" />
        {recent.data.length ? (
          <RecentlyViewedRow items={recent.data.slice(0, 12)} />
        ) : (
          <EmptyState
            title="No recently viewed templates"
            body="Templates you open will appear here so you can find them again."
            action={{ href: "/templates", label: "Browse templates" }}
          />
        )}
      </section>

      <section>
        <SectionHeader title="Favorites" href="/dashboard/favorites" />
        {favorites.data.length ? (
          <TemplateGrid templates={favorites.data.slice(0, 4)} favoriteIds={favoriteIds} />
        ) : (
          <EmptyState title="No favorites yet" body="Tap the heart on any template to save it here." />
        )}
      </section>

      <section>
        <SectionHeader title="Bundles" href="/bundles" />
        {bundles.length ? (
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {bundles.slice(0, 3).map((bundle) => <li key={bundle.id}><BundleCard bundle={bundle} /></li>)}
          </ul>
        ) : (
          <EmptyState title="No bundles available" body="There are no bundles to show right now." action={{ href: "/bundles", label: "Browse bundles" }} />
        )}
      </section>
    </div>
  );
}
