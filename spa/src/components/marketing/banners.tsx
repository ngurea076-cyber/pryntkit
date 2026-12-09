import { Button } from "@pryntkit/ui/components/button";
import { Check, ChevronLeft, ChevronRight, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { type Banner, safeColor, trackBannerEvent } from "@/lib/banners";

function BannerLink({ banner, className }: { banner: Banner; className?: string }) {
  if (!banner.ctaHref || !banner.ctaLabel) return null;
  const external = banner.ctaHref.startsWith("https://");
  return external ? (
    <a href={banner.ctaHref} rel="noopener noreferrer" target="_blank" className={className} onClick={() => trackBannerEvent(banner.id, "click")}>
      {banner.ctaLabel}
    </a>
  ) : (
    <Link to={banner.ctaHref} className={className} onClick={() => trackBannerEvent(banner.id, "click")}>
      {banner.ctaLabel}
    </Link>
  );
}

/** Thin bar above the header (first active announcement). */
export function AnnouncementBar({ banner }: { banner: Banner }) {
  useEffect(() => { trackBannerEvent(banner.id, "impression"); }, [banner.id]);
  return (
    <div
      role="region"
      aria-label="Announcement"
      className="flex min-h-9 flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-[13px]"
      style={{ backgroundColor: safeColor(banner.backgroundColor, "#0b4fd9"), color: safeColor(banner.textColor, "#ffffff") }}
    >
      <span className="font-medium">{banner.title}</span>
      {banner.body && <span className="opacity-85">{banner.body}</span>}
      <BannerLink banner={banner} className="underline underline-offset-4" />
    </div>
  );
}

/** Full-width promotional panel (homepage). */
export function PromoPanel({ banner }: { banner: Banner }) {
  useEffect(() => { trackBannerEvent(banner.id, "impression"); }, [banner.id]);
  const bg = safeColor(banner.backgroundColor, "#0b4fd9");
  const fg = safeColor(banner.textColor, "#ffffff");
  return (
    <section className="px-3 pt-4 sm:px-4">
      <div className="relative mx-auto flex min-h-[52svh] max-w-[1440px] flex-col items-center justify-center gap-6 overflow-hidden rounded-[5px] px-6 py-20 text-center" style={{ backgroundColor: bg, color: fg }}>
        {banner.imageUrl && (
          <img src={banner.imageUrl} alt="" className="max-h-[36vh] max-w-[80vw] rounded-lg object-contain shadow-float" />
        )}
        <h2 className="max-w-3xl text-4xl font-medium sm:text-[40px]">{banner.title}</h2>
        {banner.body && <p className="max-w-xl text-sm opacity-85">{banner.body}</p>}
        {banner.ctaHref && banner.ctaLabel && (
          <Button asChild size="lg" className="border-0" style={{ backgroundColor: fg, color: bg }}>
            <BannerLink banner={banner} />
          </Button>
        )}
      </div>
    </section>
  );
}

/** Slim strip above listings. */
export function StripBanner({ banner }: { banner: Banner }) {
  useEffect(() => { trackBannerEvent(banner.id, "impression"); }, [banner.id]);
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4"
      style={{ backgroundColor: safeColor(banner.backgroundColor, "#eef3fd"), color: safeColor(banner.textColor, "#0b2a6b") }}
    >
      <div>
        <p className="font-medium">{banner.title}</p>
        {banner.body && <p className="text-sm opacity-85">{banner.body}</p>}
      </div>
      <BannerLink banner={banner} className="text-sm font-medium underline underline-offset-4" />
    </div>
  );
}

/** Admin-configured dashboard offer carousel, limited to three eligible banners. */
export function DashboardBannerCarousel({ banners }: { banners: Banner[] }) {
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const banner = banners[index];

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, banners.length - 1)));
  }, [banners.length]);

  useEffect(() => {
    if (banners.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % banners.length), 6000);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  useEffect(() => setCopied(false), [index]);
  useEffect(() => { if (banner) trackBannerEvent(banner.id, "impression"); }, [banner?.id]);

  if (!banner?.imageUrl) return null;

  async function copyCoupon() {
    if (!banner.couponCode) return;
    trackBannerEvent(banner.id, "click");
    try {
      await navigator.clipboard.writeText(banner.couponCode);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const actionClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-slate-900 shadow-md transition hover:bg-white/90";

  return (
    <section aria-label="Offers for you" aria-roledescription="carousel" className="grid gap-3">
      <div className="relative isolate flex min-h-[210px] items-end overflow-hidden rounded-[5px] bg-slate-900 text-white sm:min-h-[240px] lg:min-h-[260px]">
        <img key={banner.id} src={banner.imageUrl} alt="" className="absolute inset-0 -z-20 size-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/75 via-black/40 to-black/10" />
        <div className="max-w-2xl px-5 py-6 sm:px-8 sm:py-8">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{banner.title}</h2>
          {banner.body && <p className="mt-2 max-w-xl text-sm text-white/90 sm:text-base">{banner.body}</p>}
          {banner.actionType === "COPY_CODE" && banner.couponCode ? (
            <Button type="button" onClick={() => void copyCoupon()} className={`${actionClass} mt-4`}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied!" : banner.ctaLabel || `Copy ${banner.couponCode}`}
            </Button>
          ) : banner.actionType !== "NONE" && banner.ctaHref ? (
            <Button asChild className={`${actionClass} mt-4`}><BannerLink banner={banner} /></Button>
          ) : null}
        </div>

        {banners.length > 1 && (
          <>
            <button type="button" aria-label="Previous offer" onClick={() => setIndex((current) => (current - 1 + banners.length) % banners.length)} className="absolute left-3 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/55"><ChevronLeft className="size-5" /></button>
            <button type="button" aria-label="Next offer" onClick={() => setIndex((current) => (current + 1) % banners.length)} className="absolute right-3 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/55"><ChevronRight className="size-5" /></button>
          </>
        )}
      </div>
      {banners.length > 1 && (
        <div className="flex items-center justify-center gap-2" role="tablist" aria-label="Choose an offer">
          {banners.map((item, dot) => <button key={item.id} type="button" role="tab" aria-selected={index === dot} aria-label={`Show offer ${dot + 1}`} onClick={() => setIndex(dot)} className={`h-2 rounded-full transition-all ${index === dot ? "w-6 bg-primary" : "w-2 bg-slate-300 hover:bg-slate-400"}`} />)}
        </div>
      )}
    </section>
  );
}
