import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "@pryntkit/ui/components/button";
import { TemplatePurchasePanel } from "@/components/checkout/template-purchase-panel";
import { FavoriteButton } from "@/components/catalog/favorite-button";
import { RecordView } from "@/components/catalog/record-view";
import { SaveToCollection } from "@/components/catalog/save-to-collection";
import { TemplateGrid } from "@/components/catalog/template-card";
import { formatDimensions, formatPrice, getTemplate, type TemplateDetail as Detail } from "@/lib/catalog";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const singular = (name: string) => name.replace(/s$/i, "");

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

  if (t === null || loading) return <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">Loading…</div>;
  if (t === false) return <div className="mx-auto max-w-2xl px-4 py-24 text-center text-muted-foreground">Template not found. <Link to="/templates" className="text-primary">Browse templates</Link></div>;

  const session = !!user;
  const specs = [
    { label: "Size", value: t.sizeLabel },
    { label: "Dimensions", value: formatDimensions(t.dimensions) },
    { label: "Orientation", value: t.orientation[0]!.toUpperCase() + t.orientation.slice(1) },
    { label: "Pages", value: String(t.pageCount) },
    { label: "Category", value: t.category.name },
  ];

  return (
    <>
      {session && <RecordView templateId={t.id} />}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex min-h-[60vh] items-center justify-center bg-surface p-8 sm:p-16 lg:sticky lg:top-14 lg:h-[calc(100svh-3.5rem)]">
          <img src={t.previewUrl} alt={`${t.title}: editable ${singular(t.category.name)} template`} className="max-h-full max-w-full object-contain shadow-2xl" />
        </div>

        <aside className="grid content-start gap-8 px-6 py-10 sm:px-10">
          <div className="grid gap-2 text-center">
            <p className="text-xs font-medium tracking-[0.25em] text-muted-foreground uppercase">
              <Link to={`/templates?category=${t.category.slug}`} className="hover:text-foreground">
                {t.category.name}
              </Link>
            </p>
            <h1 className="text-[28px] leading-tight font-medium">{t.title}</h1>
            <p className="text-2xl tabular-nums">{formatPrice(t)}</p>
            <p className="text-xs text-muted-foreground">
              {t.access === "free" ? (t.allowGuestDownload ? "Free to edit and download" : "Free to edit · sign in to download") : `Includes ${t.accessDays} days of editing and downloads`}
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

          <div className="grid gap-3">
            <TemplatePurchasePanel template={t} signedIn={session} />
            {session ? (
              <div className="grid grid-cols-2 gap-3">
                <FavoriteButton templateId={t.id} initial={favoriteIds.has(t.id)} withLabel />
                <SaveToCollection templateId={t.id} />
              </div>
            ) : (
              <Button asChild variant="secondary">
                <Link to={`/sign-in?next=${encodeURIComponent(`/templates/${t.slug}`)}`}>Sign in to save</Link>
              </Button>
            )}
          </div>

          {t.tags.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {t.tags.map((tag) => (
                <Link
                  key={tag}
                  to={`/templates?q=${encodeURIComponent(tag)}`}
                  className="rounded-sm bg-surface px-2.5 py-1 text-xs hover:bg-secondary-hover"
                >
                  {tag}
                </Link>
              ))}
            </div>
          )}
        </aside>
      </div>

      {t.related.length > 0 && (
        <section className="mx-auto grid max-w-[1440px] gap-8 px-4 py-20 sm:px-8">
          <h2 className="text-center text-2xl font-medium">More {t.category.name}</h2>
          <TemplateGrid templates={t.related} favoriteIds={favoriteIds} />
        </section>
      )}
    </>
  );
}
