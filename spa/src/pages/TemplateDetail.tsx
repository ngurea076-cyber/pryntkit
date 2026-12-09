import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Button } from "@pryntkit/ui/components/button";
import { FavoriteButton } from "@/components/catalog/favorite-button";
import { RecordView } from "@/components/catalog/record-view";
import { TemplateGrid } from "@/components/catalog/template-card";
import { TemplatePurchasePanel } from "@/components/checkout/template-purchase-panel";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDimensions, formatPrice, getTemplate, type TemplateDetail as Detail } from "@/lib/catalog";
import { Skeleton } from "@pryntkit/ui/components/primitives";

export function TemplateDetail() {
  const { slug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [t, setT] = useState<Detail | null | false>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setT(null);
    getTemplate(slug).then((template) => { if (active) setT(template); }).catch(() => { if (active) setT(false); });
    return () => { active = false; };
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

  useEffect(() => {
    const purchaseIntent = new URLSearchParams(location.search).get("purchase") === "1";
    if (!purchaseIntent || loading || !slug || !t || t.access !== "premium") return;
    if (!user) {
      const returnPath = `/templates/${slug}?purchase=1`;
      navigate(`/sign-in?next=${encodeURIComponent(returnPath)}`, { replace: true });
      return;
    }
    document.getElementById("template-access")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [location.search, loading, navigate, slug, t, user]);

  if (t === null || loading) return <div className="mx-auto grid max-w-[1280px] gap-6 px-4 py-8 sm:px-8 lg:grid-cols-2"><Skeleton className="aspect-[4/3] w-full rounded-[5px]" /><div className="grid content-start gap-5"><Skeleton className="h-8 w-4/5" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-40 w-full" /><Skeleton className="h-12 w-full rounded-xl" /></div></div>;
  if (t === false) return <div className="mx-auto max-w-2xl px-4 py-24 text-center text-muted-foreground">Template not found. <Link to="/templates" className="text-primary-text">Browse templates</Link></div>;

  const session = !!user;
  const specs = [
    { label: "Size", value: t.sizeLabel || "Custom size" },
    { label: "Dimensions", value: formatDimensions(t.dimensions) },
    { label: "Orientation", value: t.orientation[0]!.toUpperCase() + t.orientation.slice(1) },
    { label: "Pages", value: String(t.pageCount) },
  ];
  const favoriteAction = () => (
    <FavoriteButton templateId={t.id} initial={favoriteIds.has(t.id)} withLabel addLabel="Add to favourite" savedLabel="Saved" className="h-12 w-full rounded-xl px-2 text-[11px] sm:text-sm" />
  );
  const customizeAction = () => t.access === "free" ? (
    <Button asChild size="lg" className="h-12 w-full rounded-xl">
      <Link to={`/templates/${t.slug}/edit`}>Customize</Link>
    </Button>
  ) : (
    <Button size="lg" className="h-12 w-full rounded-xl" onClick={() => document.getElementById("template-access")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
      Customize
    </Button>
  );

  return (
    <>
      {session && <RecordView templateId={t.id} />}

      <div className="mx-auto grid max-w-[1280px] gap-6 px-4 pt-5 pb-28 sm:px-8 sm:pt-8 sm:pb-28 lg:grid-cols-[minmax(0,1.15fr)_minmax(360px,.85fr)] lg:items-start lg:gap-12 lg:py-12">
        <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[5px] bg-[#e8f7fc] p-4 sm:p-7 lg:sticky lg:top-8">
          <img src={t.previewUrl} alt={`${t.title} template preview`} className="max-h-full max-w-full rounded-xl object-contain shadow-lg sm:rounded-2xl" />
        </div>

        <aside className="grid content-start gap-6 lg:gap-7">
          <div className="flex items-start justify-between gap-4 border-b border-[#edf0f4] pb-4">
            <h1 className="min-w-0 text-left text-[26px] leading-tight font-semibold tracking-tight text-[#1d2734] sm:text-3xl">{t.title}</h1>
            <div className="shrink-0 text-right">
              <p className="text-xl font-semibold tabular-nums text-[#1d2734]">{formatPrice(t)}</p>
              {t.access !== "free" && <p className="mt-1 text-xs text-muted-foreground">{t.accessDays} days access</p>}
            </div>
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
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_28px_rgba(15,23,42,.10)] backdrop-blur-xl md:static md:z-auto md:border-0 md:bg-transparent md:px-0 md:pt-0 md:pb-0 md:shadow-none md:backdrop-blur-none">
            <div className="mx-auto grid max-w-lg grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)] gap-3 md:max-w-none">
              {favoriteAction()}
              {customizeAction()}
            </div>
          </div>
        </aside>
      </div>

      {t.related.length > 0 && (
        <section className="mx-auto grid max-w-[1440px] gap-8 px-4 pt-16 pb-32 sm:px-8 sm:pt-20 sm:pb-20">
          <h2 className="text-center text-2xl font-medium">More templates</h2>
          <TemplateGrid templates={t.related} favoriteIds={favoriteIds} />
        </section>
      )}
    </>
  );
}
