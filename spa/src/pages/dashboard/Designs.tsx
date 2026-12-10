import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@pryntkit/ui/components/dialog";
import { Bell, Check, Clock3, Copy, Gift, Printer, Search, Share2, Trash2, Trophy } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { EmptyState } from "@/components/dashboard/empty-state";
import { TemplateGrid } from "@/components/catalog/template-card";
import { BundleCard } from "@/components/catalog/bundle-card";
import { DashboardBannerCarousel } from "@/components/marketing/banners";
import { getDashboardBanners, type Banner } from "@/lib/banners";
import { getBundles, type Bundle } from "@/lib/bundles";
import { api } from "@/lib/api";
import { designEditPath } from "@/lib/design-url";
import type { TemplateCard } from "@/lib/catalog";
import { DesignCardSkeletons, TemplateCardSkeletons } from "@/components/loading/skeletons";
import {
  getEntitlements,
  getDesigns,
  getFavorites,
  getShared,
  type DesignSummary,
  type EntitlementRow,
  type SharedCard,
} from "@/lib/dashboard";

interface DashboardNotification {
  id: string;
  title: string;
  message: string;
  href: string;
  at: string | null;
  icon: LucideIcon;
  kind: string;
}

interface PrintOrderNotification {
  id: string;
  reference: string;
  designTitle: string | null;
  status: string;
  updatedAt: string;
}

interface DashboardOffer {
  id: string;
  name: string;
  description: string | null;
  label: string;
  endsAt: string | null;
}

interface CampaignNotification {
  id: string;
  title: string;
  used: number;
  participants: number;
  createdAt: string;
}

const notificationDate = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

function createNotifications(
  entitlements: EntitlementRow[],
  shared: SharedCard[],
  offers: DashboardOffer[],
  printOrders: PrintOrderNotification[],
  campaigns: CampaignNotification[],
): DashboardNotification[] {
  const now = Date.now();
  const week = 7 * 24 * 60 * 60 * 1000;
  const month = 30 * 24 * 60 * 60 * 1000;
  const rows: DashboardNotification[] = [];

  for (const entitlement of entitlements) {
    const expires = new Date(entitlement.expiresAt).getTime();
    if (!Number.isFinite(expires) || expires > now + week || expires < now - week) continue;
    const expired = expires <= now;
    const duration = Math.max(1, Math.ceil(Math.abs(expires - now) / (24 * 60 * 60 * 1000)));
    rows.push({
      id: `access:${entitlement.templateId}:${entitlement.expiresAt}`,
      title: expired ? "Template access ended" : "Template access expiring",
      message: `${entitlement.template.title} ${expired ? `expired ${duration} day${duration === 1 ? "" : "s"} ago` : `expires in ${duration} day${duration === 1 ? "" : "s"}`}.`,
      href: "/dashboard/purchases",
      at: entitlement.expiresAt,
      icon: Clock3,
      kind: "Access",
    });
  }

  for (const invitation of shared) {
    const created = invitation.shareCreatedAt ? new Date(invitation.shareCreatedAt).getTime() : NaN;
    if (!Number.isFinite(created) || now - created > month) continue;
    rows.push({
      id: `invite:${invitation.slug}:${invitation.shareCreatedAt}`,
      title: "Design invitation",
      message: `You were invited to use ${invitation.title}.`,
      href: `/shared/${invitation.slug}`,
      at: invitation.shareCreatedAt,
      icon: Share2,
      kind: "Invite",
    });
  }

  for (const offer of offers) {
    rows.push({
      id: `offer:${offer.id}`,
      title: offer.label || offer.name,
      message: offer.description || `A new offer is available: ${offer.name}.`,
      href: "/offers",
      at: offer.endsAt,
      icon: Gift,
      kind: "Promotion",
    });
  }

  const statusLabels: Record<string, string> = {
    REQUESTED: "request received",
    QUOTED: "quote ready",
    PAYMENT_PENDING: "payment needed",
    IN_PRODUCTION: "printing started",
    READY_FOR_DELIVERY: "ready for delivery",
    COMPLETED: "completed",
    CANCELLED: "cancelled",
  };
  for (const order of printOrders) {
    const updated = new Date(order.updatedAt).getTime();
    if (!Number.isFinite(updated) || now - updated > month) continue;
    rows.push({
      id: `print:${order.id}:${order.updatedAt}`,
      title: "Print order update",
      message: `${order.designTitle || order.reference}: ${statusLabels[order.status] || order.status.toLowerCase().replaceAll("_", " ")}.`,
      href: "/dashboard/print-orders",
      at: order.updatedAt,
      icon: Printer,
      kind: "Print order",
    });
  }

  for (const campaign of campaigns) {
    const uses = Math.max(campaign.used ?? 0, campaign.participants ?? 0);
    const milestone = Math.floor(uses / 100) * 100;
    if (milestone < 100) continue;
    rows.push({
      id: `achievement:${campaign.id}:${milestone}`,
      title: "Campaign milestone",
      message: `${campaign.title} has reached ${milestone} uses.`,
      href: "/dashboard/events",
      at: campaign.createdAt,
      icon: Trophy,
      kind: "Achievement",
    });
  }

  return rows.sort((a, b) => (b.at ? new Date(b.at).getTime() : 0) - (a.at ? new Date(a.at).getTime() : 0));
}

type TabKey = "all" | "favorites" | "shared";

const tabs: { id: TabKey; label: string }[] = [
  { id: "all", label: "All designs" },
  { id: "favorites", label: "Favorites" },
  { id: "shared", label: "Shared with me" },
];

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });
const normalized = (value: string) => value.trim().toLocaleLowerCase();
const matchesQuery = (query: string, ...values: (string | null | undefined)[]) =>
  !query || values.some((value) => value?.toLocaleLowerCase().includes(query));

function DesignCards({
  designs,
  onDelete,
  onDuplicate,
  deletingId,
  duplicatingId,
}: {
  designs: DesignSummary[];
  onDelete: (design: DesignSummary) => void;
  onDuplicate: (design: DesignSummary) => void;
  deletingId: string | null;
  duplicatingId: string | null;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
      {designs.map((design) => (
        <li key={design.id} className="group relative overflow-hidden rounded-2xl border border-[#e8eaf2] bg-white transition-shadow hover:shadow-card">
          <Link to={designEditPath(design)} className="block">
            <div className="flex aspect-[4/4.8] items-center justify-center overflow-hidden bg-[#f0f2f8] p-4 sm:p-6">
              <img src={design.previewUrl} alt="" loading="lazy" decoding="async" className="max-h-full max-w-full object-contain shadow-sm transition-transform duration-300 group-hover:scale-[1.025]" />
            </div>
          </Link>
          {design.expiryLabel && <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-[10px] font-semibold text-slate-700 shadow-sm"><Clock3 className="size-3" aria-hidden />{design.expiryLabel}</span>}
          <div className="flex min-w-0 items-start gap-2 px-3.5 py-3 sm:px-4">
            <div className="min-w-0 flex-1">
              <Link to={designEditPath(design)} className="block min-w-0">
              <p className="truncate text-sm font-medium group-hover:text-primary-text">{design.title}</p>
              </Link>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                {design.template?.title ?? "Design"}{design.updatedAt ? ` · edited ${dateFormat.format(new Date(design.updatedAt))}` : ""}
              </p>
            </div>
          <button
            type="button"
            aria-label={`Duplicate ${design.title}`}
            title={design.template?.access === "premium" ? "Duplicate (new purchase required)" : "Duplicate design"}
            disabled={duplicatingId === design.id}
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); onDuplicate(design); }}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:border-primary/30 hover:bg-primary/10 hover:text-primary-text disabled:opacity-50"
          >
            <Copy className="size-4" aria-hidden />
          </button>
          </div>
          <button
            type="button"
            aria-label={`Delete ${design.title}`}
            title="Delete saved design"
            disabled={deletingId === design.id}
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); onDelete(design); }}
            className="absolute top-2 right-2 z-10 grid size-8 place-items-center rounded-full border border-slate-200 bg-white/95 text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Designs() {
  const { user } = useAuth();
  const [tab, setTab] = useState<TabKey>("all");
  const [dashboardBanners, setDashboardBanners] = useState<Banner[]>([]);
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState("");
  const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
  const [entitlements, setEntitlements] = useState<EntitlementRow[]>([]);
  const [deletingDesignId, setDeletingDesignId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DesignSummary | null>(null);
  const [duplicatingDesignId, setDuplicatingDesignId] = useState<string | null>(null);
  const [designDeleteError, setDesignDeleteError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<TemplateCard[] | null>(null);
  const [shared, setShared] = useState<{ data: SharedCard[]; verificationRequired: boolean } | null>(null);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<DashboardNotification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setNotificationsLoading(true);
    const isOrganizer = user.accountType === "creator" || user.isStaff;
    Promise.all([
      getEntitlements().catch(() => []),
      getShared().then((result) => result.data).catch(() => []),
      api.get<{ data: DashboardOffer[] }>("/offers").then((result) => result.data ?? []).catch(() => []),
      api.get<PrintOrderNotification[]>("/me/print-orders").catch(() => []),
      isOrganizer ? api.get<CampaignNotification[]>("/organizer/campaigns").catch(() => []) : Promise.resolve([]),
    ]).then(([entitlements, shared, offers, printOrders, campaigns]) => {
      if (active) {
        setEntitlements(entitlements);
        setNotifications(createNotifications(entitlements, shared, offers, printOrders, campaigns));
      }
    }).finally(() => { if (active) setNotificationsLoading(false); });
    return () => { active = false; };
  }, [showNotifications, user]);

  useEffect(() => {
    let active = true;
    getDashboardBanners(user?.id).then((data) => { if (active) setDashboardBanners(data); }).catch(() => {});
    getDesigns().then((data) => { if (active) setDesigns(data); }).catch(() => { if (active) setDesigns([]); });
    getBundles().then((data) => { if (active) setBundles(data); }).catch(() => {});
    return () => { active = false; };
  }, [user?.id]);

  // Load secondary tabs only when the user opens them; first dashboard visit needs just designs.
  useEffect(() => {
    let active = true;
    if (tab === "favorites" && favorites === null) {
      getFavorites().then((data) => { if (active) setFavorites(data); }).catch(() => { if (active) setFavorites([]); });
    }
    if (tab === "shared" && shared === null) {
      getShared().then((data) => { if (active) setShared(data); }).catch(() => { if (active) setShared({ data: [], verificationRequired: false }); });
    }
    return () => { active = false; };
  }, [tab, favorites, shared]);

  const search = normalized(query);
  const designRows = useMemo(() => (designs ?? []).filter((item) => matchesQuery(search, item.title, item.template?.title)), [designs, search]);
  const designRowsWithExpiry = useMemo(() => {
    const expiresByTemplate = new Map<string, number>();
    for (const entitlement of entitlements) {
      const expiresAt = new Date(entitlement.expiresAt).getTime();
      if (entitlement.active && expiresAt > Date.now()) expiresByTemplate.set(entitlement.templateId, Math.max(expiresByTemplate.get(entitlement.templateId) ?? 0, expiresAt));
    }
    return designRows.map((design) => {
      const expiresAt = design.templateId ? expiresByTemplate.get(design.templateId) : undefined;
      if (!expiresAt) return design;
      const remaining = expiresAt - Date.now();
      const expiryLabel = remaining >= 24 * 60 * 60 * 1000 ? `${Math.ceil(remaining / 86400000)}d left` : remaining >= 3600000 ? `${Math.ceil(remaining / 3600000)}h left` : `${Math.max(1, Math.ceil(remaining / 60000))}m left`;
      return { ...design, expiryLabel };
    });
  }, [designRows, entitlements]);
  const favoriteRows = useMemo(() => (favorites ?? []).filter((item) => matchesQuery(search, item.title, item.category.name)), [favorites, search]);
  const sharedRows = useMemo(() => (shared?.data ?? []).filter((item) => matchesQuery(search, item.title, item.category.name)), [shared, search]);
  const bundleRows = useMemo(() => bundles.filter((item) => matchesQuery(search, item.title, item.description)), [bundles, search]);

  const favoriteIds = new Set((favorites ?? []).map((item) => item.id));
  const loading = tab === "all" ? designs === null : tab === "favorites" ? favorites === null : shared === null;

  const emptyState = (title: string, body: string) => (
    <EmptyState
      title={search ? "No matching items" : title}
      body={search ? "Try a different search." : body}
      action={!search ? { href: "/templates", label: "Browse templates" } : undefined}
    />
  );

  async function deleteDesign() {
    const design = deleteTarget;
    if (!design) return;
    const id = design.id;
    setDeletingDesignId(id);
    setDesignDeleteError(null);
    try {
      await api.del(`/designs/${id}`);
      setDesigns((current) => current?.filter((item) => item.id !== id) ?? []);
      setDeleteTarget(null);
    } catch {
      setDesignDeleteError("This design could not be deleted. Please try again.");
    } finally {
      setDeletingDesignId(null);
    }
  }

  async function duplicateDesign(design: DesignSummary) {
    if (!design.template) return;
    if (design.template.access === "premium") {
      window.location.assign(`/templates/${encodeURIComponent(design.template.slug)}?purchase=1&duplicateDesign=${encodeURIComponent(design.id)}`);
      return;
    }
    setDuplicatingDesignId(design.id);
    setDesignDeleteError(null);
    try {
      const copy = await api.post<{ id: string; slug: string }>(`/designs/${encodeURIComponent(design.id)}/duplicate`);
      setDesigns((current) => current ? [{ ...design, id: copy.id, slug: copy.slug, title: `${design.title} (Copy)`, updatedAt: new Date().toISOString() }, ...current] : current);
    } catch {
      setDesignDeleteError("This design could not be duplicated. Please try again.");
    } finally {
      setDuplicatingDesignId(null);
    }
  }

  return (
    <div className="grid gap-6 sm:gap-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight sm:text-3xl">Hi, {user?.name?.split(/\s+/)[0] || "there"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Find your next design today.</p>
        </div>
        <div className="relative">
          <button type="button" onClick={() => setShowNotifications((shown) => !shown)} aria-label={`Notifications${notifications.length ? `, ${notifications.length} updates` : ""}`} aria-expanded={showNotifications} className="relative grid size-10 shrink-0 place-items-center rounded-xl bg-white text-foreground ring-1 ring-black/5 transition hover:bg-slate-50">
            <Bell className="size-[19px]" strokeWidth={1.8} />
            {notifications.length > 0 && <span className="absolute -top-1 -right-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-none text-primary-foreground ring-2 ring-[#f8f9fc]">{notifications.length > 9 ? "9+" : notifications.length}</span>}
          </button>
          {showNotifications && (
            <div role="dialog" aria-label="Notifications" className="absolute top-12 right-0 z-30 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-100 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h2 className="text-sm font-semibold">Notifications</h2>
                <span className="text-xs text-muted-foreground">Recent updates</span>
              </div>
              <div className="max-h-[min(65vh,28rem)] overflow-y-auto p-2">
                {notificationsLoading ? (
                  <p className="px-3 py-8 text-center text-sm text-muted-foreground">Loading updates…</p>
                ) : notifications.length === 0 ? (
                  <div role="status" className="px-3 py-8 text-center">
                    <Check className="mx-auto mb-2 size-5 text-emerald-600" />
                    <p className="text-sm font-medium">You’re all caught up</p>
                    <p className="mt-1 text-xs text-muted-foreground">Access, invitations, offers, print orders and campaign milestones will show here.</p>
                  </div>
                ) : (
                  <ul className="grid gap-1">
                    {notifications.slice(0, 30).map(({ id, title, message, href, at, icon: Icon, kind }) => (
                      <li key={id}>
                        <Link to={href} onClick={() => setShowNotifications(false)} className="flex items-start gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-slate-50">
                          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-primary-text"><Icon className="size-4" strokeWidth={1.8} aria-hidden /></span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-medium">{title}</span>
                              <span className="shrink-0 text-[10px] text-muted-foreground">{kind}</span>
                            </span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{message}</span>
                            {at && <span className="mt-1 block text-[10px] text-muted-foreground/80">{notificationDate.format(new Date(at))}</span>}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      <form onSubmit={(event) => { event.preventDefault(); setQuery(searchText); }} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-slate-400" aria-hidden />
          <Input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search your designs" aria-label="Search your designs" className="h-12 rounded-2xl border-0 bg-white pl-11 shadow-sm ring-1 ring-black/5 placeholder:text-slate-400 focus-visible:ring-primary/40" />
        </label>
        <Button type="submit" className="h-12 justify-center gap-2 rounded-2xl px-3 sm:px-5">
          <Search className="size-4" /><span>Search</span>
        </Button>
      </form>

      <DashboardBannerCarousel banners={dashboardBanners} />

      <div className="-mx-4 overflow-x-auto border-b border-border/70 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div role="tablist" aria-label="Your designs" className="flex w-max gap-6 sm:gap-8">
          {tabs.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-1 py-3 text-sm font-medium transition-colors duration-200 ${tab === item.id ? "border-primary text-primary-text" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <section role="tabpanel" aria-label={tabs.find((item) => item.id === tab)?.label}>
        {loading ? (
          tab === "all" ? <DesignCardSkeletons count={8} /> : <TemplateCardSkeletons count={8} />
        ) : tab === "all" ? (
          designRows.length ? <><DesignCards designs={designRowsWithExpiry} onDelete={setDeleteTarget} onDuplicate={duplicateDesign} deletingId={deletingDesignId} duplicatingId={duplicatingDesignId} />{designDeleteError && <p role="alert" className="text-sm text-destructive">{designDeleteError}</p>}</> : emptyState("No designs yet", "Customize a template and your saved designs will appear here.")
        ) : tab === "favorites" ? (
          favoriteRows.length ? <TemplateGrid templates={favoriteRows} favoriteIds={favoriteIds} shareable={false} /> : emptyState("No favorites yet", "Save templates with the heart button to find them here.")
        ) : shared?.verificationRequired ? (
          <EmptyState title="Verify your email first" body="Invitations are linked to your email address. Verify it to see designs shared with you." action={{ href: "/dashboard/settings", label: "Account settings" }} />
        ) : sharedRows.length ? <TemplateGrid templates={sharedRows} favoriteIds={favoriteIds} hrefFor={(template) => `/shared/${template.slug}`} shareable={false} /> : emptyState("Nothing shared with you yet", "Templates shared with your email address will appear here.")}
      </section>

      <section className="grid gap-4 border-t border-border/70 pt-6 sm:pt-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Bundles</h2>
            <p className="mt-1 text-sm text-muted-foreground">Get a set of related templates together.</p>
          </div>
          <Link to="/bundles" className="text-sm font-medium text-primary-text hover:underline">View all</Link>
        </div>
        {bundleRows.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {bundleRows.slice(0, 3).map((bundle) => <li key={bundle.id}><BundleCard bundle={bundle} /></li>)}
          </ul>
        ) : <p className="rounded-2xl border border-dashed border-[#dfe3ee] bg-white px-5 py-7 text-sm text-muted-foreground">No bundles are available right now.</p>}
      </section>
      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open && !deletingDesignId) { setDeleteTarget(null); setDesignDeleteError(null); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete saved design?</DialogTitle>
            <DialogDescription>This will permanently delete “{deleteTarget?.title}” from My designs. This action cannot be undone.</DialogDescription>
          </DialogHeader>
          {designDeleteError && <p role="alert" className="text-sm text-destructive">{designDeleteError}</p>}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={!!deletingDesignId} onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={!!deletingDesignId} onClick={() => void deleteDesign()}>{deletingDesignId ? "Deleting…" : "Delete design"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
