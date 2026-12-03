import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { ArrowRight, FilePlus2, LayoutGrid, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RecentlyViewedRow } from "@/components/dashboard/recently-viewed-row";
import type { DesignSummary, RecentlyViewedItem } from "@/lib/dashboard";
import { getDesigns, getRecentlyViewed } from "@/lib/dashboard";
import { useAuth } from "@/lib/auth";

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

export function DashboardOverview() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
  const [recent, setRecent] = useState<RecentlyViewedItem[]>([]);
  const firstName = user?.name.trim().split(/\s+/)[0] || "there";

  useEffect(() => {
    getDesigns().then(setDesigns).catch(() => setDesigns([]));
    getRecentlyViewed().then(setRecent).catch(() => setRecent([]));
  }, []);

  return (
    <div className="grid gap-9 sm:gap-11">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-primary uppercase">Your workspace</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-[34px]">Hi, {firstName}</h1>
          <p className="mt-1 text-sm text-muted-foreground sm:text-[15px]">What would you like to create today?</p>
        </div>
        <Button asChild className="rounded-full px-5">
          <Link to="/templates"><FilePlus2 className="size-4" aria-hidden />Create a design</Link>
        </Button>
      </header>

      {params.get("verified") === "1" && (
        <Alert variant="success">
          <AlertDescription>Your email address is verified. Welcome to PryntKit!</AlertDescription>
        </Alert>
      )}

      <section aria-label="Get started" className="grid gap-3 sm:grid-cols-2">
        <Link to="/templates" className="group flex min-h-28 items-center gap-4 rounded-2xl border border-[#e8eaf2] bg-white p-5 shadow-[0_1px_2px_rgba(20,30,60,.03)] transition-shadow hover:shadow-card sm:p-6">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-secondary text-primary"><Sparkles className="size-5" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Start with a template</span>
            <span className="mt-1 block text-sm text-muted-foreground">Find a design for your next idea.</span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" aria-hidden />
        </Link>
        <Link to="/templates?access=free" className="group flex min-h-28 items-center gap-4 rounded-2xl border border-[#e8eaf2] bg-white p-5 shadow-[0_1px_2px_rgba(20,30,60,.03)] transition-shadow hover:shadow-card sm:p-6">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#f2efff] text-[#6846c7]"><LayoutGrid className="size-5" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Explore free designs</span>
            <span className="mt-1 block text-sm text-muted-foreground">Browse and customize at no cost.</span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" aria-hidden />
        </Link>
      </section>

      <section className="grid gap-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Recent designs</h2>
            <p className="mt-1 text-sm text-muted-foreground">Pick up where you left off.</p>
          </div>
          <Link to="/dashboard/designs" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            View all <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>

        {designs === null ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" aria-label="Loading recent designs">
            {Array.from({ length: 4 }, (_, i) => <div key={i} className="aspect-[4/4.8] animate-pulse rounded-2xl bg-white" />)}
          </div>
        ) : designs.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
            {designs.slice(0, 8).map((design) => (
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
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-[#d8dcec] bg-white/70 px-5 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div>
              <h3 className="font-semibold">Your next design starts here</h3>
              <p className="mt-1 text-sm text-muted-foreground">Choose a template, make it yours, and find it here next time.</p>
            </div>
            <Button asChild variant="outline" className="rounded-full bg-white">
              <Link to="/templates">Browse templates</Link>
            </Button>
          </div>
        )}
      </section>

      {recent.length > 0 && (
        <section className="grid gap-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">Recently viewed</h2>
              <p className="mt-1 text-sm text-muted-foreground">Templates you looked at recently.</p>
            </div>
            <Link to="/dashboard/recently-viewed" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              View all <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <RecentlyViewedRow items={recent.slice(0, 6)} />
        </section>
      )}
    </div>
  );
}
