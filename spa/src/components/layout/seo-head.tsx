import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { api } from "@/lib/api";
import { getCategories, type CategorySummary } from "@/lib/catalog";

const SITE = "PryntKit";
const ORIGIN = (import.meta.env.VITE_SITE_URL || "https://pryntkit.co.ke").replace(/\/$/, "");
const DEFAULT_SHARE_IMAGE = `${ORIGIN}/images/main-logo.png`;
const DEFAULT_DESCRIPTION = "Choose a design, customize it online, then download print-ready files or order to print. Create posters, flyers, invitations, business cards and more with PryntKit.";
const STATIC: Record<string, { title: string; description: string }> = {
  "/": { title: "Editable Design Templates for Posters, Cards & Invitations", description: DEFAULT_DESCRIPTION },
  "/templates": { title: "Editable Design Templates | Posters, Flyers & More", description: "Browse editable poster, flyer, invitation, business card and certificate templates. Customize online and download print-ready files." },
  "/bundles": { title: "Design Template Bundles | PryntKit", description: "Explore curated design template bundles for events, businesses and special occasions." },
  "/blog": { title: "Design Tips & Ideas | PryntKit Blog", description: "Ideas and practical tips for creating effective posters, flyers, invitations and business designs." },
  "/about": { title: "About PryntKit | Design Templates Made Simple", description: "Learn how PryntKit helps people create polished designs from editable templates." },
  "/how-it-works": { title: "How PryntKit Works | Choose, Customize, Download", description: "Choose a ready-made design, personalize its text and photos, then download your finished file." },
  "/pricing": { title: "Template Pricing & Access | PryntKit", description: "Compare free and premium design templates and see the access details before you customize." },
  "/faqs": { title: "Frequently Asked Questions | PryntKit", description: "Answers about editing templates, saving designs, payments and downloading print-ready files." },
  "/contact": { title: "Contact PryntKit Support", description: "Contact the PryntKit team for help with templates, your account, payments or downloads." },
  "/offers": { title: "Design Offers & Promotions | PryntKit", description: "See current offers and promotions on editable design templates." },
  "/terms": { title: "Terms of Service | PryntKit", description: "Read the terms that apply when using PryntKit templates and services." },
  "/privacy": { title: "Privacy Policy | PryntKit", description: "Learn how PryntKit handles account information, designs and uploaded images." },
  "/refunds": { title: "Refund Policy | PryntKit", description: "Review PryntKit's refund policy for purchases and other services." },
};

function meta(selector: string, attr: string, value: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(selector);
  if (!tag) {
    tag = document.createElement("meta");
    const [key, content] = attr.split("=");
    tag.setAttribute(key!, content!.replaceAll('"', ""));
    document.head.append(tag);
  }
  tag.content = value;
}

function setSeo({ title, description, url, image, type = "website", robots = "index, follow", keywords, jsonLd }: {
  title: string; description: string; url: string; image?: string; type?: string; robots?: string; keywords?: string; jsonLd?: unknown;
}) {
  const shareImage = image || DEFAULT_SHARE_IMAGE;
  const imagePath = new URL(shareImage, ORIGIN).pathname.toLowerCase();
  const imageType = imagePath.endsWith(".jpg") || imagePath.endsWith(".jpeg") ? "image/jpeg" : imagePath.endsWith(".webp") ? "image/webp" : imagePath.endsWith(".svg") ? "image/svg+xml" : "image/png";
  document.title = title;
  meta('meta[name="description"]', 'name="description"', description);
  meta('meta[name="robots"]', 'name="robots"', robots);
  meta('meta[property="og:type"]', 'property="og:type"', type);
  meta('meta[property="og:site_name"]', 'property="og:site_name"', SITE);
  meta('meta[property="og:title"]', 'property="og:title"', title);
  meta('meta[property="og:description"]', 'property="og:description"', description);
  meta('meta[property="og:url"]', 'property="og:url"', url);
  meta('meta[name="twitter:card"]', 'name="twitter:card"', "summary_large_image");
  meta('meta[name="twitter:title"]', 'name="twitter:title"', title);
  meta('meta[name="twitter:description"]', 'name="twitter:description"', description);
  meta('meta[property="og:image"]', 'property="og:image"', shareImage);
  meta('meta[property="og:image:secure_url"]', 'property="og:image:secure_url"', shareImage);
  meta('meta[property="og:image:type"]', 'property="og:image:type"', imageType);
  meta('meta[property="og:image:alt"]', 'property="og:image:alt"', title);
  meta('meta[name="twitter:image"]', 'name="twitter:image"', shareImage);
  if (keywords) meta('meta[name="keywords"]', 'name="keywords"', keywords);
  else document.head.querySelector('meta[name="keywords"]')?.remove();
  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.append(canonical); }
  canonical.href = url;
  let schema = document.getElementById("pk-seo-schema");
  if (jsonLd) {
    if (!schema) {
      const script = document.createElement("script");
      script.id = "pk-seo-schema";
      script.type = "application/ld+json";
      schema = script;
      document.head.append(schema);
    }
    schema.textContent = JSON.stringify(jsonLd).replace(/</g, "\\u003c");
  } else schema?.remove();
}

const noIndexPath = (path: string) => ["/dashboard", "/admin", "/designs", "/builder", "/design-studio", "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/checkout", "/shared", "/embed", "/events"].some((prefix) => path === prefix || path.startsWith(`${prefix}/`)) || /^\/templates\/[^/]+\/edit$/.test(path);
const absoluteImage = (value?: string | null) => value ? new URL(value, ORIGIN).toString() : DEFAULT_SHARE_IMAGE;
const templateShareImage = (template: any) => {
  const candidate = template.thumbnailUrl || template.previewUrl;
  return candidate && /\.svg(?:$|[?#])/i.test(candidate)
    ? `${ORIGIN}/api/templates/${encodeURIComponent(template.slug)}/preview.jpg`
    : absoluteImage(candidate);
};

export function SeoHead() {
  const location = useLocation();
  useEffect(() => {
    let active = true;
    const path = location.pathname.replace(/\/$/, "") || "/";
    const params = new URLSearchParams(location.search);
    const categorySlug = path === "/templates" ? params.get("category") : null;
    const stableQuery = categorySlug && params.size === 1 && !categorySlug.includes(",");
    const canonicalPath = path === "/templates" && stableQuery ? `/templates?category=${encodeURIComponent(categorySlug!)}` : path;
    const url = `${ORIGIN}${canonicalPath}`;
    const base = STATIC[path] ?? { title: `${SITE} | Editable Design Templates`, description: DEFAULT_DESCRIPTION };
    const knownDynamic = /^\/templates\/[^/]+$/.test(path) || /^\/blog\/[^/]+$/.test(path) || /^\/bundles\/[^/]+$/.test(path);
    const robots = noIndexPath(path) || (!STATIC[path] && !knownDynamic) || (path === "/templates" && params.size > 0 && !stableQuery) || (path === "/templates" && params.get("page") === "1" && params.size > 1) ? "noindex, follow" : "index, follow";
    const org = { "@context": "https://schema.org", "@type": "Organization", name: SITE, url: ORIGIN, email: "support@pryntkit.co.ke", logo: `${ORIGIN}/images/main-logo.svg` };
    const website = { "@context": "https://schema.org", "@type": "WebSite", name: SITE, url: ORIGIN, potentialAction: { "@type": "SearchAction", target: `${ORIGIN}/templates?q={search_term_string}`, "query-input": "required name=search_term_string" } };
    setSeo({ ...base, url, robots, image: DEFAULT_SHARE_IMAGE, jsonLd: path === "/" ? [org, website] : { "@context": "https://schema.org", "@type": "WebPage", name: base.title, description: base.description, url } });

    async function loadDynamicSeo() {
      try {
        if (path === "/templates" && categorySlug) {
          const categories = await getCategories();
          const category = categories.find((item: CategorySummary) => item.slug === categorySlug);
          if (active && category) {
            const title = `${category.name} Templates | Customize Online | ${SITE}`;
            const description = category.description || `Browse editable ${category.name.toLowerCase()} templates. Customize your design online, then download print-ready files.`;
            setSeo({ title, description, url, robots, image: absoluteImage(category.coverUrl), jsonLd: { "@context": "https://schema.org", "@type": "CollectionPage", name: title, description, url, isPartOf: { "@type": "WebSite", name: SITE, url: ORIGIN }, breadcrumb: { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: ORIGIN }, { "@type": "ListItem", position: 2, name: "Templates", item: `${ORIGIN}/templates` }, { "@type": "ListItem", position: 3, name: category.name, item: url }] } } });
          } else if (active) {
            setSeo({ ...base, url: `${ORIGIN}/templates`, robots: "noindex, follow" });
          }
          return;
        }
        const templateMatch = path.match(/^\/templates\/([^/]+)$/);
        if (templateMatch) {
          const t = await api.get<any>(`/templates/${encodeURIComponent(templateMatch[1]!)}`);
          if (!active) return;
          const title = t.seoTitle || `${t.title} Template | Customize Online | ${SITE}`;
          const description = t.seoDescription || t.description || `Customize the ${t.title} template online, then download a print-ready design.`;
          const image = templateShareImage(t);
          const crumbs = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: ORIGIN }, { "@type": "ListItem", position: 2, name: "Templates", item: `${ORIGIN}/templates` }, { "@type": "ListItem", position: 3, name: t.category?.name || "Design template", item: `${ORIGIN}/templates?category=${encodeURIComponent(t.category?.slug || "")}` }, { "@type": "ListItem", position: 4, name: t.title, item: url }] };
          const creativeWork = { "@context": "https://schema.org", "@type": "CreativeWork", name: t.title, description, image, url, isAccessibleForFree: String(t.access).toUpperCase() === "FREE", offers: { "@type": "Offer", price: String((Number(t.priceCents) || 0) / 100), priceCurrency: "KES", availability: "https://schema.org/InStock", url } };
          setSeo({ title, description, url, image, keywords: t.seoKeywords || undefined, jsonLd: [crumbs, creativeWork] });
          return;
        }
        const blogMatch = path.match(/^\/blog\/([^/]+)$/);
        if (blogMatch) {
          const post = await api.get<any>(`/blog/${encodeURIComponent(blogMatch[1]!)}`);
          if (!active) return;
          const title = `${post.title} | PryntKit Blog`;
          const description = post.excerpt || String(post.body || "").replace(/<[^>]*>/g, " ").slice(0, 155);
          const image = absoluteImage(post.coverUrl || post.cover_url);
          setSeo({ title, description, url, image, type: "article", jsonLd: { "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title, description, image, datePublished: post.publishedAt || post.published_at, dateModified: post.updatedAt || post.updated_at, author: { "@type": "Organization", name: SITE }, publisher: { "@type": "Organization", name: SITE, url: ORIGIN }, mainEntityOfPage: url } });
          return;
        }
        const bundleMatch = path.match(/^\/bundles\/([^/]+)$/);
        if (bundleMatch) {
          const bundle = await api.get<any>(`/bundles/${encodeURIComponent(bundleMatch[1]!)}`);
          if (!active) return;
          const title = `${bundle.title} Template Bundle | ${SITE}`;
          const description = bundle.description || `Explore the ${bundle.title} bundle of editable design templates.`;
          const image = absoluteImage(bundle.coverUrl);
          setSeo({ title, description, url, image, jsonLd: { "@context": "https://schema.org", "@type": "Product", name: bundle.title, description, image, offers: { "@type": "Offer", price: String((Number(bundle.priceCents) || 0) / 100), priceCurrency: "KES", availability: "https://schema.org/InStock", url } } });
        }
      } catch { /* Keep the page's useful route-level metadata when content is unavailable. */ }
    }
    void loadDynamicSeo();
    return () => { active = false; };
  }, [location.pathname, location.search]);
  return null;
}
