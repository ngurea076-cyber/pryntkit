import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { TemplatePurchasePanel } from "@/components/checkout/template-purchase-panel";
import { RecordView } from "@/components/catalog/record-view";
import { TemplateDetailActions } from "@/components/catalog/template-detail-actions";
import { TemplateGrid } from "@/components/catalog/template-card";
import { formatDimensions, formatPrice, getTemplate } from "@/lib/catalog";
import { optionalUserApi } from "@/lib/server-api";
import { getSession } from "@/lib/session";
import { jsonLd, singular, siteUrl } from "@/lib/seo";

type Detail = Awaited<ReturnType<typeof getTemplate>>;

/** "Wedding Invitation Template: Customize & Print in Kenya" (no doubled "template"). */
function seoTitle(t: Detail): string {
  const name = /template$/i.test(t.title) ? t.title : `${t.title} Template`;
  return `${name}: ${t.access === "free" ? "Free to Customize" : "Customize"} & Print in Kenya`;
}

function seoDescription(t: Detail): string {
  const lead = t.description.trim().replace(/.?$/, ".");
  return `${lead} ${formatPrice(t)} editable ${singular(t.category.name)} template (${t.sizeLabel}). Edit online, download a print-ready PDF, or order printing in Nairobi.`.slice(0, 300);
}

/** Share image: the admin's square thumbnail (JPEG) or a rendered JPEG of the design; never SVG. */
const shareImage = (t: Detail) => (t.thumbnailUrl.includes(".svg") ? `/api/v1/templates/${t.slug}/preview.jpg` : t.thumbnailUrl);

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTemplate((await params).slug);
  const title = seoTitle(t);
  const description = seoDescription(t);
  return {
    title,
    description,
    keywords: [...t.tags, `${singular(t.category.name)} template`, `${singular(t.category.name)} printing Nairobi`],
    alternates: { canonical: `/templates/${t.slug}` },
    openGraph: { type: "website", title, description, url: `/templates/${t.slug}`, images: [{ url: shareImage(t), alt: `${t.title} design` }] },
    twitter: { card: "summary_large_image", title, description, images: [shareImage(t)] },
  };
}

export default async function TemplateDetailPage({ params }: Props) {
  const { slug } = await params;
  const [t, session] = await Promise.all([getTemplate(slug), getSession()]);
  // Renamed template: send old links and search engines to the current URL (308 permanent).
  if (t.slug !== slug) permanentRedirect(`/templates/${t.slug}`);
  const favoriteIds = session
    ? new Set((await optionalUserApi<{ data: string[] }>("/me/favorites/ids"))?.data ?? [])
    : undefined;
  const base = siteUrl();
  const url = `${base}/templates/${t.slug}`;

  const structured = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        name: t.title,
        description: t.description,
        url,
        sku: t.id,
        image: [new URL(shareImage(t), base).toString(), new URL(t.previewUrl, base).toString()],
        category: t.category.name,
        brand: { "@type": "Brand", name: "PryntKit" },
        ...(t.tags.length ? { keywords: t.tags.join(", ") } : {}),
        offers: {
          "@type": "Offer",
          url,
          priceCurrency: t.currency,
          price: (t.access === "free" ? 0 : t.priceCents / 100).toFixed(2),
          availability: "https://schema.org/InStock",
          seller: { "@id": `${base}/#organization` },
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
          { "@type": "ListItem", position: 2, name: t.category.name, item: `${base}/templates?category=${t.category.slug}` },
          { "@type": "ListItem", position: 3, name: t.title, item: url },
        ],
      },
    ],
  };

  const specs = [
    { label: "Size", value: t.sizeLabel },
    { label: "Dimensions", value: formatDimensions(t.dimensions) },
    { label: "Orientation", value: t.orientation[0]!.toUpperCase() + t.orientation.slice(1) },
    { label: "Pages", value: String(t.pageCount) },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        // "<" is escaped so the JSON cannot terminate the script element.
        dangerouslySetInnerHTML={jsonLd(structured)}
      />
      {session && <RecordView templateId={t.id} />}

      <div className="mx-auto grid max-w-[1280px] gap-6 px-4 pt-5 pb-28 sm:px-8 sm:pt-8 sm:pb-28 lg:grid-cols-[minmax(0,1.15fr)_minmax(360px,.85fr)] lg:items-start lg:gap-12 lg:py-12">
        <div className="flex min-h-[60vh] items-center justify-center bg-surface p-8 sm:p-16 lg:sticky lg:top-14 lg:h-[calc(100svh-3.5rem)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- static SVG preview */}
          <img src={t.previewUrl} alt={`${t.title} template preview`} className="max-h-full max-w-full object-contain shadow-2xl" />
        </div>

        <aside className="grid content-start gap-6 lg:gap-7">
          <div className="flex items-start justify-between gap-4 border-b border-[#edf0f4] pb-4">
            <h1 className="min-w-0 text-left text-[26px] leading-tight font-semibold tracking-tight text-[#1d2734] sm:text-3xl">{t.title}</h1>
            <div className="shrink-0 text-right">
              <p className="text-2xl tabular-nums">{formatPrice(t)}</p>
              {t.access !== "free" && <p className="mt-1 text-xs text-muted-foreground">7 days access</p>}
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

          <div id="template-access" className="scroll-mt-24">
            <TemplatePurchasePanel template={t} signedIn={!!session} />
          </div>
          <TemplateDetailActions templateId={t.id} slug={t.slug} initialFavorite={favoriteIds?.has(t.id) ?? false} free={t.access === "free"} />
        </aside>
      </div>

      {t.related.length > 0 && (
        <section className="mx-auto grid max-w-[1440px] gap-8 px-4 py-20 sm:px-8">
          <h2 className="text-center text-2xl font-medium">More templates</h2>
          <TemplateGrid templates={t.related} favoriteIds={favoriteIds} />
        </section>
      )}
    </>
  );
}
