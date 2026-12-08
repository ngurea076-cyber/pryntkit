import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { Bell, Check, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { CollectionForm } from "@/components/dashboard/collection-actions";
import { CollectionTiles } from "@/components/dashboard/collection-tiles";
import { EmptyState } from "@/components/dashboard/empty-state";
import { TemplateGrid } from "@/components/catalog/template-card";
import { DashboardBannerCarousel } from "@/components/marketing/banners";
import { getDashboardBanners, type Banner } from "@/lib/banners";
import { listTemplates, type TemplateCard } from "@/lib/catalog";
import {
  getCollections,
  getDesigns,
  getFavorites,
  getShared,
  type CollectionSummary,
  type DesignSummary,
  type SharedCard,
} from "@/lib/dashboard";

type TabKey = "all" | "designs" | "favorites" | "shared";

const tabs: { id: TabKey; label: string }[] = [
  { id: "all", label: "All" },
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
  const { user } = useAuth();
  const [tab, setTab] = useState<TabKey>("all");
  const [allTemplates, setAllTemplates] = useState<TemplateCard[] | null>(null);
  const [dashboardBanners, setDashboardBanners] = useState<Banner[]>([]);
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState("");
  const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
  const [favorites, setFavorites] = useState<TemplateCard[] | null>(null);
  const [shared, setShared] = useState<{ data: SharedCard[]; verificationRequired: boolean } | null>(null);
  const [collections, setCollections] = useState<CollectionSummary[] | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);

  const loadCollections = useCallback(() => {
    getCollections().then(setCollections).catch(() => setCollections([]));
  }, []);

  useEffect(() => {
    listTemplates(new URLSearchParams({ pageSize: "48" })).then((result) => setAllTemplates(result.data)).catch(() => setAllTemplates([]));
    getDashboardBanners().then(setDashboardBanners);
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
  const allRows = useMemo(() => (allTemplates ?? []).filter((item) => matchesQuery(search, item.title, item.category.name)), [allTemplates, search]);

  const favoriteIds = new Set((favorites ?? []).map((item) => item.id));
  const loading = tab === "all" ? allTemplates === null : tab === "designs" ? designs === null : tab === "favorites" ? favorites === null : shared === null;

  const emptyState = (title: string, body: string) => (
    <EmptyState
      title={search ? "No matching items" : title}
      body={search ? "Try a different search." : body}
      action={!search ? { href: "/templates", label: "Browse templates" } : undefined}
    />
  );

  return (
    <div className="grid gap-6 sm:gap-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight sm:text-3xl">Hi, {user?.name?.split(/\s+/)[0] || "there"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Find your next design today.</p>
        </div>
        <div className="relative">
          <button type="button" onClick={() => setShowNotifications((shown) => !shown)} aria-label="Notifications" aria-expanded={showNotifications} className="relative grid size-10 shrink-0 place-items-center rounded-full bg-white text-foreground shadow-sm ring-1 ring-black/5 transition hover:bg-slate-50">
            <Bell className="size-[19px]" strokeWidth={1.8} />
            <span className="absolute right-2 top-2 size-2 rounded-full bg-primary ring-2 ring-white" />
          </button>
          {showNotifications && <div role="status" className="absolute right-0 top-12 z-20 w-64 rounded-2xl border border-slate-100 bg-white p-4 text-sm shadow-xl"><div className="flex items-center gap-2 font-medium"><Check className="size-4 text-emerald-600" />You’re all caught up</div><p className="mt-1 text-xs text-muted-foreground">New design and payment updates will appear here.</p></div>}
        </div>
      </header>

      <form onSubmit={(event) => { event.preventDefault(); setQuery(searchText); }} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-slate-400" aria-hidden />
          <Input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search templates and designs" aria-label="Search templates and designs" className="h-12 rounded-2xl border-0 bg-white pl-11 shadow-sm ring-1 ring-black/5 placeholder:text-slate-400 focus-visible:ring-primary/40" />
        </label>
        <Button type="submit" className="h-12 justify-center gap-2 rounded-2xl px-5">
          <Search className="size-4" />Search
        </Button>
      </form>

      <DashboardBannerCarousel banners={dashboardBanners} />

      <div className="-mx-4 overflow-x-auto border-b border-border/70 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div role="tablist" aria-label="Template sections" className="flex w-max gap-6 sm:gap-8">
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
        ) : tab === "all" ? (
          allRows.length ? <TemplateGrid templates={allRows} favoriteIds={favoriteIds} /> : emptyState("No templates available", "Browse the catalog again later.")
        ) : tab === "designs" ? (
          designRows.length ? <DesignCards designs={designRows} /> : emptyState("No designs yet", "Customize a template and your saved designs will appear here.")
        ) : tab === "favorites" ? (
          favoriteRows.length ? <TemplateGrid templates={favoriteRows} favoriteIds={favoriteIds} /> : emptyState("No favorites yet", "Save templates with the heart button to find them here.")
        ) : shared?.verificationRequired ? (
          <EmptyState title="Verify your email first" body="Invitations are linked to your email address. Verify it to see designs shared with you." action={{ href: "/dashboard/settings", label: "Account settings" }} />
        ) : sharedRows.length ? <TemplateGrid templates={sharedRows} favoriteIds={favoriteIds} hrefFor={(template) => `/shared/${template.slug}`} /> : emptyState("Nothing shared with you yet", "Templates shared with your email address will appear here.")}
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
