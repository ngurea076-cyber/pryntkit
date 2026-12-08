import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "@pryntkit/ui/components/button";
import { FavoriteButton } from "@/components/catalog/favorite-button";
import { RecordView } from "@/components/catalog/record-view";
import { TemplateGrid } from "@/components/catalog/template-card";
import { TemplatePurchasePanel } from "@/components/checkout/template-purchase-panel";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDimensions, formatPrice, getTemplate, type TemplateDetail as Detail } from "@/lib/catalog";

export function TemplateDetail() {
  const { slug } = useParams();
  const { user, loading } = useAuth();
  const [t, setT] = useState<Detail | null | false>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!slug) return;
    getTemplate(slug).then(setT).catch(() => setT(false));
  }, [slug]);

  useEffect(() => {
    if (!t) return;
    const oldTitle = document.title;
    const descriptionTag = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const keywordsTag = document.querySelector<HTMLMetaElement>('meta[name="keywords"]');
    const oldDescription = descriptionTag?.content;
    const oldKeywords = keywordsTag?.content;
    document.title = t.seoTitle || `${t.title} | PryntKit`;
    if (descriptionTag) descriptionTag.content = t.seoDescription || t.description;
    if (keywordsTag && t.seoKeywords) keywordsTag.content = t.seoKeywords;
    return () => {
      document.title = oldTitle;
      if (descriptionTag && oldDescription !== undefined) descriptionTag.content = oldDescription;
      if (keywordsTag && oldKeywords !== undefined) keywordsTag.content = oldKeywords;
    };
  }, [t]);

  useEffect(() => {
    if (user) apiFetch<{ data: string[] }>("/me/favorites/ids").then((f) => setFavoriteIds(new Set(f.data))).catch(() => {});
  }, [user]);

  if (t === null || loading) return <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">Loading...</div>;
  if (t === false) return <div className="mx-auto max-w-2xl px-4 py-24 text-center text-muted-foreground">Template not found. <Link to="/templates" className="text-primary">Browse templates</Link></div>;

  const session = !!user;
  const specs = [
    { label: "Size", value: t.sizeLabel || "Custom size" },
    { label: "Dimensions", value: formatDimensions(t.dimensions) },
    { label: "Orientation", value: t.orientation[0]!.toUpperCase() + t.orientation.slice(1) },
    { label: "Pages", value: String(t.pageCount) },
  ];
  const bundlesAction = () => (
    <Button asChild variant="secondary" className="h-12 rounded-xl px-2 text-xs sm:text-sm">
      <Link to="/bundles">Explore bundles</Link>
    </Button>
  );
  const customizeAction = () => t.access === "free" ? (
    <Button asChild size="lg" className="h-12 rounded-xl">
      <Link to={`/templates/${t.slug}/edit`}>Customize</Link>
    </Button>
  ) : (
    <Button size="lg" className="h-12 rounded-xl" onClick={() => document.getElementById("template-access")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
      Customize
    </Button>
  );

  return (
    <>
      {session && <RecordView templateId={t.id} />}

      <div className="mx-auto grid max-w-[1280px] gap-6 px-4 pt-5 pb-28 sm:px-8 sm:pt-8 sm:pb-28 lg:grid-cols-[minmax(0,1.15fr)_minmax(360px,.85fr)] lg:items-start lg:gap-12 lg:py-12">
        <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[24px] bg-[#e8f7fc] p-4 sm:rounded-[30px] sm:p-7 lg:sticky lg:top-8">
          <img src={t.previewUrl} alt={`${t.title} template preview`} className="max-h-full max-w-full rounded-xl object-contain shadow-lg sm:rounded-2xl" />
          <FavoriteButton templateId={t.id} initial={favoriteIds.has(t.id)} className="absolute right-3 top-3 size-10 border border-white/80 bg-white/95 text-slate-600 shadow-md hover:text-rose-500 sm:right-5 sm:top-5" />
        </div>

        <aside className="grid content-start gap-6 lg:gap-7">
          <div className="grid gap-4">
            <h1 className="text-[26px] leading-tight font-semibold tracking-tight text-[#1d2734] sm:text-3xl">{t.title}</h1>
            <div className="flex flex-wrap items-center gap-2" aria-label="Template categories">
              <Link to={`/templates?category=${t.category.slug}`} className="rounded-full bg-[#eef6fb] px-3 py-1.5 text-xs font-medium text-[#236185] transition hover:bg-[#e2f0f8]">
                {t.category.name}
              </Link>
              {t.tags.map((tag) => (
                <Link key={tag} to={`/templates?q=${encodeURIComponent(tag)}`} className="rounded-full bg-[#f4f6f8] px-3 py-1.5 text-xs text-[#546170] transition hover:bg-[#e9edf1]">
                  {tag}
                </Link>
              ))}
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-[#edf0f4] pb-4">
              <span className="text-sm text-muted-foreground">Price</span>
              <p className="text-xl font-semibold tabular-nums text-[#1d2734]">{formatPrice(t)}</p>
            </div>
            <p className="text-xs text-muted-foreground">
              {t.access === "free" ? (t.allowGuestDownload ? "Free to edit and download" : "Free to edit - sign in to download") : `Includes ${t.accessDays} days of editing and downloads`}
            </p>
          </div>

          <p className="text-sm leading-relaxed text-foreground/80">{t.description}</p>

          <dl className="grid divide-y border-y text-sm">
            {specs.map((s) => (
              <div key={s.label} className="flex justify-between py-3">
                <dt className="text-muted-foreground">{s.label}</dt>
                <dd className="font-medium">{s.value}</dd>
              </div>
            ))}
          </dl>

          {t.access !== "free" && (
            <div id="template-access" className="scroll-mt-24">
              <TemplatePurchasePanel template={t} signedIn={session} />
            </div>
          )}
          <div className="hidden grid-cols-2 gap-3 md:grid">
            {bundlesAction()}
            {customizeAction()}
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_28px_rgba(15,23,42,.10)] backdrop-blur-xl md:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-2 gap-3">
          {bundlesAction()}
          {customizeAction()}
        </div>
      </div>

      {t.related.length > 0 && (
        <section className="mx-auto grid max-w-[1440px] gap-8 px-4 pt-16 pb-32 sm:px-8 sm:pt-20 sm:pb-20">
          <h2 className="text-center text-2xl font-medium">More {t.category.name}</h2>
          <TemplateGrid templates={t.related} favoriteIds={favoriteIds} />
        </section>
      )}
    </>
  );
}
