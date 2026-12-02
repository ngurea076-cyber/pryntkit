import { Button } from "@pryntkit/ui/components/button";
import { ChevronLeft, ChevronRight, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterBar } from "@/components/catalog/filter-bar";
import { SearchForm } from "@/components/catalog/search-form";
import { TemplateGrid } from "@/components/catalog/template-card";
import { BundleCard } from "@/components/catalog/bundle-card";
import { getBundles, type Bundle } from "@/lib/bundles";
import { getCategories, listTemplates } from "@/lib/catalog";
import { optionalUserApi } from "@/lib/server-api";
import { StripBanner } from "@/components/marketing/banners";
import { getBanners } from "@/lib/banners";
import { categorySeo, jsonLd, siteUrl } from "@/lib/seo";

type SearchParams = Record<string, string | string[] | undefined>;

const FORWARDED = ["q", "category", "access", "orientation", "size", "minPrice", "maxPrice", "sort", "page"] as const;

function toParams(raw: SearchParams): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of FORWARDED) {
    const value = raw[key];
    const single = Array.isArray(value) ? value[0] : value;
    if (single) params.set(key, single.slice(0, 100));
  }
  return params;
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const params = toParams(await searchParams);
  const q = params.get("q");
  const categorySlug = params.get("category");
  const category = categorySlug ? (await getCategories()).find((c) => c.slug === categorySlug) : undefined;
  const seo = category && categorySeo(category);
  const title = q ? `“${q}” templates` : seo ? seo.title : "All Design Templates: Posters, Flyers, Cards & Invitations";
  const description = seo
    ? seo.description
    : "Browse editable, print-ready templates for posters, flyers, business cards, invitations, certificates, banners and menus. Customize online and print in Nairobi.";
  // Filtered permutations shouldn't be indexed separately; the full list and category pages are.
  const indexable = !q && params.size === (categorySlug ? 1 : 0);
  const canonical = category ? `/templates?category=${category.slug}` : "/templates";
  return {
    title,
    description,
    keywords: seo?.keywords,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, ...(category?.coverUrl ? { images: [category.coverUrl] } : {}) },
    robots: indexable ? undefined : { index: false, follow: true },
  };
}

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = toParams(await searchParams);
  const [categories, result, favorites, strips] = await Promise.all([
    getCategories(),
    listTemplates(params),
    optionalUserApi<{ data: string[] }>("/me/favorites/ids"),
    getBanners("TEMPLATES_TOP"),
  ]);
  const favoriteIds = favorites ? new Set(favorites.data) : undefined;
  const q = params.get("q");
  const category = categories.find((c) => c.slug === params.get("category"));
  const seo = category && !q ? categorySeo(category) : undefined;
  const { page, totalPages, total } = result.pagination;
  const base = siteUrl();
  const structured = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
          { "@type": "ListItem", position: 2, name: "Templates", item: `${base}/templates` },
          ...(category ? [{ "@type": "ListItem", position: 3, name: category.name, item: `${base}/templates?category=${category.slug}` }] : []),
        ],
      },
      {
        "@type": "ItemList",
        itemListElement: result.data.map((t, i) => ({ "@type": "ListItem", position: i + 1, url: `${base}/templates/${t.slug}`, name: t.title })),
      },
      ...(seo?.faqs.length
        ? [{ "@type": "FAQPage", mainEntity: seo.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }]
        : []),
    ],
  };

  const pageHref = (n: number) => {
    const next = new URLSearchParams(params);
    if (n <= 1) next.delete("page");
    else next.set("page", String(n));
    const qs = next.toString();
    return (qs ? `/templates?${qs}` : "/templates") as never;
  };

  return (
    <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-12 sm:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <div className="grid gap-4">
        <h1 className="text-[32px] font-medium">
          {q ? <>Results for “{q}”</> : seo ? seo.h1 : "All design templates"}
        </h1>
        {!q && <p className="max-w-2xl text-muted-foreground">{seo ? seo.description : "Editable posters, flyers, business cards, invitations, certificates and more. Customize online, then download print-ready files or print in Nairobi."}</p>}
      </div>

      {strips.map((b) => (
        <StripBanner key={b.id} banner={b} />
      ))}

      <Suspense>
        <FilterBar
          categories={categories.map((c) => ({ value: c.slug, label: `${c.name} (${c.templateCount})` }))}
          sizes={result.facets.sizes.map((s) => ({ value: s.value, label: `${s.value} (${s.count})` }))}
          search={<SearchForm defaultValue={q ?? ""} key={q ?? ""} />}
          total={total}
        />
      </Suspense>

      {result.data.length > 0 ? (
        <TemplateGrid templates={result.data} priorityCount={4} favoriteIds={favoriteIds} />
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-md bg-surface py-16 text-center">
          <SearchX className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">No templates match your search.</p>
          <p className="text-sm text-muted-foreground">Try a different keyword or remove some filters.</p>
          <Button asChild variant="secondary">
            <Link href="/templates">Browse all templates</Link>
          </Button>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3" aria-label="Pagination">
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref(page - 1)} rel="prev">
                <ChevronLeft /> Previous
              </Link>
            </Button>
          ) : null}
          <span className="text-sm text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref(page + 1)} rel="next">
                Next <ChevronRight />
              </Link>
            </Button>
          ) : null}
        </nav>
      )}

      <TemplateBundles />

      {seo && page === 1 && (seo.intro.length > 0 || seo.faqs.length > 0) && (
        <section className="grid gap-8 border-t pt-12 lg:grid-cols-2" aria-label={`About ${seo.h1.toLowerCase()}`}>
          <div className="grid content-start gap-3">
            <h2 className="text-xl font-medium">{category!.name}, ready to customize and print</h2>
            {seo.intro.map((p) => (
              <p key={p} className="text-sm leading-relaxed text-muted-foreground">{p}</p>
            ))}
          </div>
          <div className="grid content-start gap-3">
            <h2 className="text-xl font-medium">Questions</h2>
            {seo.faqs.map((f) => (
              <details key={f.q} className="border-b pb-3">
                <summary className="cursor-pointer text-sm font-medium">{f.q}</summary>
                <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** Bottom of the catalogue: template bundles (hidden when there are none or the API is unavailable). */
async function TemplateBundles() {
  const bundles: Bundle[] = await getBundles().catch(() => []);
  if (bundles.length === 0) return null;
  return (
    <section aria-labelledby="bundles-heading" className="grid gap-8 border-t pt-12">
      <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-end sm:justify-between sm:text-left">
        <div className="grid gap-2">
          <h2 id="bundles-heading" className="text-3xl font-medium tracking-tight sm:text-4xl">
            Save with <span className="text-primary">Bundles</span>
          </h2>
          <p className="text-sm text-muted-foreground sm:text-[15px]">Everything for one occasion, for less than buying each template separately.</p>
        </div>
        <Button asChild variant="secondary">
          <Link href="/bundles">View all bundles</Link>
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
  );
}
