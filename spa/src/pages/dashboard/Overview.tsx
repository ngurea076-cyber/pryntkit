import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CollectionTiles } from "@/components/dashboard/collection-tiles";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { RecentlyViewedRow } from "@/components/dashboard/recently-viewed-row";
import { TemplateGrid } from "@/components/catalog/template-card";
import type { TemplateCard } from "@/lib/catalog";
import {
  getCollections,
  getFavorites,
  getRecentlyViewed,
  type CollectionSummary,
  type RecentlyViewedItem,
} from "@/lib/dashboard";
import { useAuth } from "@/lib/auth";

function SectionHeader({ title, href }: { title: string; href: string }) {
  return (
    <div className="mb-4 flex items-end justify-between">
      <h2 className="text-lg font-medium">{title}</h2>
      <Link to={href} className="text-sm underline underline-offset-4">
        View all
      </Link>
    </div>
  );
}

export function DashboardOverview() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [recent, setRecent] = useState<RecentlyViewedItem[]>([]);
  const [favorites, setFavorites] = useState<TemplateCard[]>([]);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);

  useEffect(() => {
    getRecentlyViewed().then(setRecent).catch(() => {});
    getFavorites().then(setFavorites).catch(() => {});
    getCollections().then(setCollections).catch(() => {});
  }, []);

  const firstName = user?.name.split(" ")[0] ?? "there";
  const favoriteIds = new Set(favorites.map((f) => f.id));

  return (
    <div className="grid gap-14">
      <PageHeading title={`Hello, ${firstName}`} description="Pick up where you left off." />
      {params.get("verified") === "1" && (
        <Alert variant="success">
          <AlertDescription>Your email address is verified. Welcome to PryntKit!</AlertDescription>
        </Alert>
      )}

      <section>
        <SectionHeader title="Continue browsing" href="/dashboard/recently-viewed" />
        {recent.length ? (
          <RecentlyViewedRow items={recent.slice(0, 12)} />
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
        {favorites.length ? (
          <TemplateGrid templates={favorites.slice(0, 4)} favoriteIds={favoriteIds} />
        ) : (
          <EmptyState title="No favorites yet" body="Tap the heart on any template to save it here." />
        )}
      </section>

      <section>
        <SectionHeader title="Collections" href="/dashboard/collections" />
        {collections.length ? (
          <CollectionTiles collections={collections.slice(0, 4)} />
        ) : (
          <EmptyState
            title="No collections yet"
            body="Group templates for an event or client using “Collection” on any template page."
          />
        )}
      </section>
    </div>
  );
}
