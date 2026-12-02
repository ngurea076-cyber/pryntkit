import { useCallback, useEffect, useState } from "react";
import { TemplateGrid } from "@/components/catalog/template-card";
import { CollectionForm } from "@/components/dashboard/collection-actions";
import { CollectionTiles } from "@/components/dashboard/collection-tiles";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { HistoryControls } from "@/components/dashboard/history-controls";
import { RecentlyViewedRow } from "@/components/dashboard/recently-viewed-row";
import type { TemplateCard } from "@/lib/catalog";
import {
  getCollections,
  getFavorites,
  getPreferences,
  getRecentlyViewed,
  getShared,
  type CollectionSummary,
  type RecentlyViewedItem,
  type SharedCard,
} from "@/lib/dashboard";

export function Favorites() {
  const [data, setData] = useState<TemplateCard[] | null>(null);
  useEffect(() => {
    getFavorites().then(setData).catch(() => setData([]));
  }, []);
  const rows = data ?? [];
  return (
    <>
      <PageHeading title="Favorites" description={data ? `${rows.length} saved ${rows.length === 1 ? "template" : "templates"}` : undefined} />
      {data === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length ? (
        <TemplateGrid templates={rows} favoriteIds={new Set(rows.map((t) => t.id))} />
      ) : (
        <EmptyState title="No favorites yet" body="Tap the heart on any template to save it here." action={{ href: "/templates", label: "Browse templates" }} />
      )}
    </>
  );
}

export function RecentlyViewed() {
  const [items, setItems] = useState<RecentlyViewedItem[] | null>(null);
  const [enabled, setEnabled] = useState(true);

  const load = useCallback(() => {
    getRecentlyViewed().then(setItems).catch(() => setItems([]));
    getPreferences().then((p) => setEnabled(p.recentlyViewedEnabled)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeading title="Recently viewed" description="Only you can see your viewing history.">
        <HistoryControls enabled={enabled} hasItems={(items?.length ?? 0) > 0} onChanged={load} />
      </PageHeading>

      {!enabled ? (
        <EmptyState title="History is turned off" body="Turn it back on to keep track of templates you open." />
      ) : items === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <EmptyState title="Nothing here yet" body="Templates you open will appear here." action={{ href: "/templates", label: "Browse templates" }} />
      ) : (
        <RecentlyViewedRow items={items} removable onRemoved={load} />
      )}
    </>
  );
}

export function Collections() {
  const [data, setData] = useState<CollectionSummary[] | null>(null);
  const load = useCallback(() => {
    getCollections().then(setData).catch(() => setData([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const rows = data ?? [];
  return (
    <>
      <PageHeading title="Collections" description="Group templates for events, clients and projects.">
        <CollectionForm onCreated={load} />
      </PageHeading>
      {data === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length ? (
        <CollectionTiles collections={rows} />
      ) : (
        <EmptyState title="No collections yet" body="Create one here, or use “Collection” on any template page." action={{ href: "/templates", label: "Browse templates" }} />
      )}
    </>
  );
}

export function SharedWithMe() {
  const [state, setState] = useState<{ data: SharedCard[]; verificationRequired: boolean } | null>(null);
  useEffect(() => {
    getShared().then(setState).catch(() => setState({ data: [], verificationRequired: false }));
  }, []);
  return (
    <>
      <PageHeading title="Shared with me" description="Private designs you've been invited to view or use." />
      {state === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : state.verificationRequired ? (
        <EmptyState title="Verify your email first" body="Invitations are linked to your email address. Verify it to see designs shared with you." action={{ href: "/dashboard/settings", label: "Account settings" }} />
      ) : state.data.length ? (
        <TemplateGrid templates={state.data} hrefFor={(t) => `/shared/${t.slug}`} />
      ) : (
        <EmptyState title="Nothing shared with you yet" body="When someone invites your email address to a private design, it appears here." action={{ href: "/templates", label: "Browse templates" }} />
      )}
    </>
  );
}
