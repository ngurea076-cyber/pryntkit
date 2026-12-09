import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@pryntkit/ui/components/button";
import { ChevronLeft, ChevronRight, SearchX } from "lucide-react";
import { FilterBar } from "@/components/catalog/filter-bar";
import { SearchForm } from "@/components/catalog/search-form";
import { TemplateGrid } from "@/components/catalog/template-card";
import { BundleCard } from "@/components/catalog/bundle-card";
import { getBundles, type Bundle } from "@/lib/bundles";
import { getCategories, listTemplates, type CategorySummary, type TemplateCard, type TemplateList } from "@/lib/catalog";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { StripBanner } from "@/components/marketing/banners";
import { getBanners, type Banner } from "@/lib/banners";
import { TemplateCardSkeletons } from "@/components/loading/skeletons";

const FORWARDED = ["q", "category", "access", "orientation", "size", "minPrice", "maxPrice", "sort", "page"] as const;

export function Templates() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [result, setResult] = useState<TemplateList | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string> | undefined>(undefined);
  const [strips, setStrips] = useState<Banner[]>([]);
  const [bundles, setBundles] = useState<Bundle[]>([]);

  const params = useMemo(() => {
    const p = new URLSearchParams();
    for (const key of FORWARDED) {
      const v = searchParams.get(key);
      if (v) p.set(key, v.slice(0, 100));
    }
    return p;
  }, [searchParams]);

  useEffect(() => {
    void getCategories().then(setCategories).catch(() => setCategories([]));
    void getBanners("TEMPLATES_TOP").then(setStrips).catch(() => setStrips([]));
    void getBundles().then(setBundles).catch(() => setBundles([]));
  }, []);

  useEffect(() => {
    setResult(null);
    let active = true;
    listTemplates(params).then((data) => { if (active) setResult(data); }).catch(() => { if (active) setResult({ data: [], facets: { sizes: [] }, pagination: { page: 1, pageSize: 24, total: 0, totalPages: 1 } }); });
    if (user) apiFetch<{ data: string[] }>("/me/favorites/ids").then((f) => { if (active) setFavoriteIds(new Set(f.data)); }).catch(() => {});
    return () => { active = false; };
  }, [params, user]);

  const q = params.get("q");
  const categorySlug = params.get("category");
  const selectedCategory = categorySlug?.includes(",") ? null : categories.find((category) => category.slug === categorySlug);
  const pagination = result?.pagination ?? { page: 1, totalPages: 1, total: 0, pageSize: 24 };
  const { page, totalPages, total } = pagination;

  const pageHref = (n: number) => {
    const next = new URLSearchParams(params);
    if (n <= 1) next.delete("page");
    else next.set("page", String(n));
    const qs = next.toString();
    return qs ? `/templates?${qs}` : "/templates";
  };

  return (
    <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-12 sm:px-8">
      <div className="grid gap-4">
        <h1 className="text-[32px] font-medium">{q ? <>Results for “{q}”</> : selectedCategory ? `${selectedCategory.name} templates` : "All design templates"}</h1>
        {!q && <p className="max-w-2xl text-muted-foreground">{selectedCategory?.description || (selectedCategory ? `Browse editable ${selectedCategory.name.toLowerCase()} templates. Customize your design online, then download print-ready files.` : "Choose a design, customize it, then download print-ready files or order to print.")}</p>}
      </div>

      {strips.map((b) => (
        <StripBanner key={b.id} banner={b} />
      ))}

      <FilterBar
        categories={categories.map((c) => ({ value: c.slug, label: `${c.name} (${c.templateCount})` }))}
        sizes={(result?.facets.sizes ?? []).map((s) => ({ value: s.value, label: `${s.value} (${s.count})` }))}
        search={<SearchForm defaultValue={q ?? ""} key={q ?? ""} />}
        total={total}
      />

      {!result ? <TemplateCardSkeletons count={8} /> : result.data.length > 0 ? (
        <TemplateGrid templates={result.data} priorityCount={4} favoriteIds={favoriteIds} />
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-md bg-surface py-16 text-center">
          <SearchX className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">No templates match your search.</p>
          <p className="text-sm text-muted-foreground">Try a different keyword or remove some filters.</p>
          <Button asChild variant="secondary">
            <Link to="/templates">Browse all templates</Link>
          </Button>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3" aria-label="Pagination">
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link to={pageHref(page - 1)} rel="prev">
                <ChevronLeft /> Previous
              </Link>
            </Button>
          ) : null}
          <span className="text-sm text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Button asChild variant="outline" size="sm">
              <Link to={pageHref(page + 1)} rel="next">
                Next <ChevronRight />
              </Link>
            </Button>
          ) : null}
        </nav>
      )}

      {bundles.length > 0 && (
        <section aria-labelledby="bundles-heading" className="grid gap-8 border-t pt-12">
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-end sm:justify-between sm:text-left">
            <div className="grid gap-2">
              <h2 id="bundles-heading" className="text-3xl font-medium tracking-tight sm:text-4xl">
                Save with <span className="text-primary-text">Bundles</span>
              </h2>
              <p className="text-sm text-muted-foreground sm:text-[15px]">Everything for one occasion, for less than buying each template separately.</p>
            </div>
            <Button asChild variant="secondary">
              <Link to="/bundles">View all bundles</Link>
            </Button>
          </div>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {bundles.slice(0, 3).map((b) => (
              <li key={b.id}>
                <BundleCard bundle={b} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
