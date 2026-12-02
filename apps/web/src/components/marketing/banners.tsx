import { Button } from "@pryntkit/ui/components/button";
import Link from "next/link";
import { type Banner, safeColor } from "@/lib/banners";

function BannerLink({ banner, className }: { banner: Banner; className?: string }) {
  if (!banner.ctaHref || !banner.ctaLabel) return null;
  const external = banner.ctaHref.startsWith("https://");
  return external ? (
    <a href={banner.ctaHref} rel="noopener noreferrer" target="_blank" className={className}>
      {banner.ctaLabel}
    </a>
  ) : (
    <Link href={banner.ctaHref as never} className={className}>
      {banner.ctaLabel}
    </Link>
  );
}

/** Thin bar above the header (first active announcement). */
export function AnnouncementBar({ banner }: { banner: Banner }) {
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
  const bg = safeColor(banner.backgroundColor, "#0b4fd9");
  const fg = safeColor(banner.textColor, "#ffffff");
  return (
    <section className="px-3 pt-4 sm:px-4">
    <div className="relative mx-auto flex min-h-[52svh] max-w-[1440px] flex-col items-center justify-center gap-6 overflow-hidden rounded-[2rem] px-6 py-20 text-center sm:rounded-[2.5rem]" style={{ backgroundColor: bg, color: fg }}>
      {banner.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- admin-provided promo artwork (site path or https)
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
