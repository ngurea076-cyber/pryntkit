import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CollectionForm } from "@/components/dashboard/collection-actions";
import { CollectionTiles } from "@/components/dashboard/collection-tiles";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { TemplateGrid } from "@/components/catalog/template-card";
import type { TemplateCard } from "@/lib/catalog";
import {
  getCollections,
  getDesigns,
  getFavorites,
  getShared,
  type CollectionSummary,
  type DesignSummary,
  type SharedCard,
} from "@/lib/dashboard";

type TabKey = "designs" | "favorites" | "shared";

const tabs: { id: TabKey; label: string }[] = [
  { id: "designs", label: "My designs" },
  { id: "favorites", label: "Favorites" },
  { id: "shared", label: "Shared with me" },
];

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });
const normalized = (value: string) => value.trim().toLocaleLowerCase();
const matchesQuery = (query: string, ...values: (string | null | undefined)[]) =>
  !query || values.some((value) => value?.toLocaleLowerCase().includes(query));

function DesignCards({ designs }: { designs: DesignSummary[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
      {designs.map((design) => (
        <li key={design.id}>
          <Link to={`/designs/${design.id}`} className="group block overflow-hidden rounded-2xl border border-[#e8eaf2] bg-white transition-shadow hover:shadow-card">
            <div className="flex aspect-[4/4.8] items-center justify-center overflow-hidden bg-[#f0f2f8] p-4 sm:p-6">
              <img src={design.previewUrl} alt="" loading="lazy" className="max-h-full max-w-full object-contain shadow-sm transition-transform duration-300 group-hover:scale-[1.025]" />
            </div>
            <div className="px-3.5 py-3 sm:px-4">
              <p className="truncate text-sm font-medium group-hover:text-primary">{design.title}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                {design.template?.title ?? "Design"}{design.updatedAt ? ` · edited ${dateFormat.format(new Date(design.updatedAt))}` : ""}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Designs() {
  const [tab, setTab] = useState<TabKey>("designs");
  const [query, setQuery] = useState("");
  const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
  const [favorites, setFavorites] = useState<TemplateCard[] | null>(null);
  const [shared, setShared] = useState<{ data: SharedCard[]; verificationRequired: boolean } | null>(null);
  const [collections, setCollections] = useState<CollectionSummary[] | null>(null);

  const loadCollections = useCallback(() => {
    getCollections().then(setCollections).catch(() => setCollections([]));
  }, []);

  useEffect(() => {
    getDesigns().then(setDesigns).catch(() => setDesigns([]));
    getFavorites().then(setFavorites).catch(() => setFavorites([]));
    getShared().then(setShared).catch(() => setShared({ data: [], verificationRequired: false }));
    loadCollections();
  }, [loadCollections]);

  const search = normalized(query);
  const designRows = useMemo(() => (designs ?? []).filter((item) => matchesQuery(search, item.title, item.template?.title)), [designs, search]);
  const favoriteRows = useMemo(() => (favorites ?? []).filter((item) => matchesQuery(search, item.title, item.category.name)), [favorites, search]);
  const sharedRows = useMemo(() => (shared?.data ?? []).filter((item) => matchesQuery(search, item.title, item.category.name)), [shared, search]);
  const collectionRows = useMemo(() => (collections ?? []).filter((item) => matchesQuery(search, item.name, item.description)), [collections, search]);

  const favoriteIds = new Set((favorites ?? []).map((item) => item.id));
  const loading = tab === "designs" ? designs === null : tab === "favorites" ? favorites === null : shared === null;

  const emptyState = (title: string, body: string) => (
    <EmptyState
      title={search ? "No matching items" : title}
      body={search ? "Try a different search." : body}
      action={!search ? { href: "/templates", label: "Browse templates" } : undefined}
    />
  );

  return (
    <div className="grid gap-6 sm:gap-8">
      <PageHeading title="My designs" description="Your saved work and shared templates in one place.">
        <Button asChild className="rounded-full"><Link to="/templates">Create a design</Link></Button>
      </PageHeading>

      <label className="relative block">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your work" aria-label="Search your work" className="h-11 rounded-xl border border-border bg-white pl-10" />
      </label>

      <div className="-mx-4 overflow-x-auto border-b border-border/70 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div role="tablist" aria-label="My designs sections" className="flex w-max gap-5">
          {tabs.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-1 py-3 text-sm font-medium transition-colors duration-200 ${tab === item.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <section role="tabpanel" aria-label={tabs.find((item) => item.id === tab)?.label}>
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : tab === "designs" ? (
          designRows.length ? <DesignCards designs={designRows} /> : emptyState("No designs yet", "Customize a template and your saved designs will appear here.")
        ) : tab === "favorites" ? (
          favoriteRows.length ? <TemplateGrid templates={favoriteRows} favoriteIds={favoriteIds} /> : emptyState("No favorites yet", "Save templates with the heart button to find them here.")
        ) : shared?.verificationRequired ? (
          <EmptyState title="Verify your email first" body="Invitations are linked to your email address. Verify it to see designs shared with you." action={{ href: "/dashboard/settings", label: "Account settings" }} />
        ) : sharedRows.length ? <TemplateGrid templates={sharedRows} hrefFor={(template) => `/shared/${template.slug}`} /> : emptyState("Nothing shared with you yet", "Templates shared with your email address will appear here.")}
      </section>

      <section className="grid gap-4 border-t border-border/70 pt-6 sm:pt-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Collections</h2>
            <p className="mt-1 text-sm text-muted-foreground">Group templates for your projects.</p>
          </div>
          <CollectionForm onCreated={loadCollections} />
        </div>
        {collections === null ? <p className="text-sm text-muted-foreground">Loading…</p> : collectionRows.length ? <CollectionTiles collections={collectionRows} /> : <p className="rounded-2xl border border-dashed border-[#dfe3ee] bg-white px-5 py-7 text-sm text-muted-foreground">Create a collection to keep related templates together.</p>}
      </section>
    </div>
  );
}
