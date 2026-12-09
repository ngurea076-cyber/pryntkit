import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import { ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HERO_CATEGORIES, type HeroSetting } from "@/lib/settings";

/** Hero preview card images (Admin → Homepage). A placeholder shows until an image is set. */
export interface HeroImages {
  left: string | null;
  center: string | null;
  right: string | null;
  categories?: HeroSetting["categories"];
}

export function Hero({ images }: { images: HeroImages }) {
  const legacyImages: Record<string, string | null> = {
    posters: images.center,
    "business-cards": images.left,
    invitations: images.right,
  };
  const carouselSlides = HERO_CATEGORIES.slice(0, 5).map((category) => ({
    ...category,
    image: images.categories?.find((saved) => saved.id === category.id)?.image ?? legacyImages[category.id] ?? null,
  }));
  const [activeSlide, setActiveSlide] = useState(0);
  useEffect(() => {
    if (carouselSlides.length < 2) return;
    const timer = window.setInterval(() => setActiveSlide((index) => (index + 1) % carouselSlides.length), 5000);
    return () => window.clearInterval(timer);
  }, [carouselSlides.length]);
  const imageAt = (offset: number) => carouselSlides[(activeSlide + offset + carouselSlides.length) % carouselSlides.length];
  const leftImage = imageAt(-1)?.image ?? undefined;
  const centerImage = imageAt(0)?.image ?? undefined;
  const rightImage = imageAt(1)?.image ?? undefined;
  const HERO_IMAGES = { left: leftImage, center: centerImage, right: rightImage };
  return (
    <section className="px-3 pt-1 sm:px-4">
      <div className="bg-brand-gradient relative isolate overflow-hidden rounded-[5px]">
        {/* Faint grid, fading out towards the bottom. */}
        <div aria-hidden className="bg-grid-pattern absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_30%,transparent_85%)]" />
        <GlassBlocks side="left" />
        <GlassBlocks side="right" />

        <div className="mx-auto flex max-w-4xl flex-col items-center px-5 pt-12 text-center text-white sm:px-6 sm:pt-28">
          <h1 className="text-[36px] leading-[1.05] font-medium tracking-tight sm:text-6xl lg:text-[76px] lg:leading-[1.05]">
            Ready-Made Designs, Made Yours in Minutes
          </h1>
          <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-white/90 sm:mt-6 sm:text-base">
            Professionally designed posters, flyers, business cards, invitations and certificates. Pick a template, add your
            details and download. No design skills needed.
          </p>
          <Button asChild variant="white" size="lg" className="mt-6 h-10 bg-[#EE008E] px-4 text-sm text-white hover:bg-[#d90080] sm:mt-10 sm:h-14 sm:px-9 sm:text-base">
            <Link to="/templates">Get started</Link>
          </Button>
        </div>

        {/* Three image-only preview cards. The center card is the active carousel slide. */}
        <div className="relative mx-auto mt-8 h-[205px] max-w-[1400px] sm:mt-20 sm:h-[350px]">
          <ImageCard src={HERO_IMAGES.left} alt={`${imageAt(-1)?.label ?? "Previous design"} preview`} className="absolute top-[72px] right-[calc(50%+136px)] w-[300px] sm:top-28 sm:right-auto sm:left-12 sm:w-[400px] lg:w-[420px]" />
          <div className="absolute top-0 left-1/2 z-10 w-[232px] -translate-x-1/2 sm:w-[400px]">
            <ImageCard src={HERO_IMAGES.center} alt={`${imageAt(0)?.label ?? "Active design"} preview`} />
            <div role="tablist" aria-label="Hero design previews" className="mt-3 flex justify-center gap-2">
              {carouselSlides.map((slide, index) => (
                <button key={slide.id} type="button" role="tab" aria-label={`Show ${slide.label}`} aria-selected={activeSlide === index} onClick={() => setActiveSlide(index)} className={`h-2 rounded-full transition-all ${activeSlide === index ? "w-7 bg-white" : "w-2 bg-white/55 hover:bg-white/80"}`} />
              ))}
            </div>
          </div>
          <ImageCard src={HERO_IMAGES.right} alt={`${imageAt(1)?.label ?? "Next design"} preview`} className="absolute top-[72px] left-[calc(50%+136px)] w-[300px] sm:top-28 sm:left-auto sm:right-12 sm:w-[400px] lg:w-[420px]" />
        </div>
      </div>
    </section>
  );
}

/** Image-only hero card; all three cards share the same clean image frame. */
function ImageCard({ src, alt, className }: { src?: string; alt: string; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-[5px] bg-white/60 p-1.5 ring-1 ring-white/70", className)}>
      {src ? <img src={src} alt={alt} className="block aspect-[4/3] w-full rounded-[3px] object-cover" /> : <div role="img" aria-label={`${alt} (image coming soon)`} className="aspect-[4/3] w-full rounded-[3px] bg-white/80" />}
    </div>
  );
}

/** Shows the image when set; otherwise a soft placeholder ready for an upload. */
export function ImageHolder({ src, alt, className, compact }: { src?: string; alt: string; className?: string; compact?: boolean }) {
  if (src) {
    return <img src={src} alt={alt} className={cn("w-full rounded-xl object-cover", className)} />;
  }
  return (
    <div
      role="img"
      aria-label={`${alt} (image coming soon)`}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-input bg-gradient-to-b from-secondary to-white text-muted-foreground",
        className,
      )}
    >
      <ImageIcon className={compact ? "size-4" : "size-6"} strokeWidth={1.5} />
      {!compact && <span className="text-xs">Image coming soon</span>}
    </div>
  );
}

/**
 * Stepped frosted blocks in the lower corners — the layered "card stack" decoration behind the
 * floating preview cards. Scales down on phones so the shapes stay visible at every width.
 */
function GlassBlocks({ side }: { side: "left" | "right" }) {
  const left = side === "left";
  // Front → back layers: the widest, shortest block sits in front and is the most visible.
  const block = "glass-block absolute bottom-0 rounded-t-[5px]";
  return (
    <div
      aria-hidden
      className={cn("absolute bottom-0 -z-10 h-[300px] w-[120px] origin-bottom sm:h-[460px] sm:w-[380px]", left ? "left-0" : "right-0")}
    >
      <div className={cn(block, "h-[285px] w-[35px] sm:h-[440px] sm:w-[150px]", left ? "left-0 rounded-tl-none" : "right-0 rounded-tr-none")} />
      <div className={cn(block, "h-[235px] w-[75px] sm:h-[360px] sm:w-[250px]", left ? "left-0" : "right-0")} />
      <div className={cn(block, "h-[180px] w-[115px] sm:h-[280px] sm:w-[350px]", left ? "left-0" : "right-0")} />
    </div>
  );
}
