import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import { Download, ImageIcon, LayoutTemplate, PenLine, Sparkles } from "lucide-react";
import Link from "next/link";

/** Hero preview card images (Admin → Homepage). A placeholder shows until an image is set. */
export interface HeroImages {
  left: string | null;
  center: string | null;
  right: string | null;
}

export function Hero({ images }: { images: HeroImages }) {
  const HERO_IMAGES = { left: images.left ?? undefined, center: images.center ?? undefined, right: images.right ?? undefined };
  return (
    <section className="mx-auto w-full px-3 pt-1 sm:px-4 md:w-[90%] md:px-0">
      <div className="bg-brand-gradient relative isolate min-h-[625px] overflow-hidden rounded-[2rem] sm:rounded-[2.5rem] md:min-h-[780px]">
        {/* Faint grid, fading out towards the bottom. */}
        <div aria-hidden className="bg-grid-pattern absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_30%,transparent_85%)]" />
        <GlassBlocks side="left" />
        <GlassBlocks side="right" />

        <div className="mx-auto flex max-w-5xl flex-col items-center px-5 pt-24 text-center text-white sm:px-6 md:pt-24">
          <h1 className="max-w-[900px] text-[26px] leading-[1.08] font-medium tracking-tight md:text-5xl lg:text-[58px] lg:leading-[1.06]">
            Ready-Made Designs, Made Yours in Minutes
          </h1>
          <p className="mt-3 max-w-2xl text-[12px] leading-[1.45] text-white/90 md:mt-5 md:text-base md:leading-relaxed">
            Professionally designed posters, flyers, business cards, invitations and certificates. Pick a template, add your
            details and download. No design skills needed.
          </p>
          <Button asChild variant="white" size="lg" className="mt-5 h-11 px-7 text-sm md:mt-7 md:h-12 md:px-8 md:text-sm">
            <Link href="/templates">Start Creating</Link>
          </Button>
        </div>

        {/* Floating preview cards, cut off by the bottom edge of the panel. */}
        <div className="relative mx-auto mt-14 h-[240px] w-full md:mt-10 md:h-[380px]">
          <Bezel className="absolute top-[56px] left-[-64%] w-[84%] md:top-24 md:left-[3%] md:w-[36%] lg:w-[30%]">
            <p className="text-[10px] text-muted-foreground md:text-sm">Business Cards</p>
            <div className="mt-1.5 flex items-center justify-between gap-2 md:mt-2 md:gap-3">
              <p className="text-[18px] tracking-tight text-foreground md:text-[34px]">
                85 × 55 <span className="text-[9px] text-muted-foreground italic md:text-sm">mm</span>
              </p>
              <Pill>Free</Pill>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 md:mt-5 md:gap-3">
              <MiniTile icon={<LayoutTemplate className="size-3.5" />} label="Front" image={HERO_IMAGES.left} />
              <MiniTile icon={<LayoutTemplate className="size-3.5" />} label="Back" />
            </div>
          </Bezel>

          <Bezel className="absolute top-0 left-1/2 w-[58%] -translate-x-1/2 md:w-[38%] lg:w-[30%]">
            <CardHeader icon={<Sparkles className="size-3.5 md:size-4" />} title="Featured Design" />
            <p className="mt-2 text-[10px] text-muted-foreground md:mt-5 md:text-sm">Event Poster</p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="text-[18px] tracking-tight text-foreground md:text-[34px]">
                A3 <span className="text-[9px] text-muted-foreground italic md:text-sm">print-ready</span>
              </p>
              <Pill>Free</Pill>
            </div>
            <ImageHolder src={HERO_IMAGES.center} alt="Featured poster design" className="mt-3 aspect-[4/3] md:mt-5" />
          </Bezel>

          <Bezel className="absolute top-[56px] right-[-64%] w-[84%] md:top-24 md:right-[3%] md:w-[36%] lg:w-[30%]">
            <CardHeader icon={<Download className="size-4" />} title="Instant Download" />
            <div className="mt-3 flex items-center justify-between rounded-full border bg-surface px-2 py-1.5 md:mt-5 md:py-2">
              <StepDot icon={<LayoutTemplate className="size-3.5" />} />
              <span className="h-px flex-1 border-t border-dashed border-input" />
              <StepDot icon={<PenLine className="size-3.5" />} active />
              <span className="h-px flex-1 border-t border-dashed border-input" />
              <StepDot icon={<Download className="size-3.5" />} />
            </div>
            <p className="mt-3 text-[10px] text-muted-foreground md:mt-5 md:text-sm">Formats</p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="text-[18px] tracking-tight text-foreground md:text-[34px]">PDF · PNG</p>
              <Pill>HD</Pill>
            </div>
            <ImageHolder src={HERO_IMAGES.right} alt="Downloaded design files" className="mt-3 aspect-[16/7] md:mt-5" />
          </Bezel>
        </div>
      </div>

    </section>
  );
}

/** White card inside a translucent frame (the double-edge look). */
function Bezel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-[1.75rem] bg-white/55 p-1 shadow-float ring-1 ring-white/70 backdrop-blur md:p-1.5", className)}>
      <div className="rounded-[1.4rem] border border-border bg-white p-2 md:p-6">{children}</div>
    </div>
  );
}

function CardHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_14px_-6px_rgb(11_79_217/0.8)] md:size-10">
        {icon}
      </span>
      <span className="text-[9px] text-foreground md:text-base">{title}</span>
    </div>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return <span className="shrink-0 rounded-full bg-success-soft px-3 py-1 text-xs font-medium text-success">{children}</span>;
}

function StepDot({ icon, active }: { icon: React.ReactNode; active?: boolean }) {
  return (
    <span
      className={cn(
        "flex size-6 items-center justify-center rounded-full md:size-8",
        active ? "bg-primary text-primary-foreground" : "bg-white text-primary ring-1 ring-border",
      )}
    >
      {icon}
    </span>
  );
}

function MiniTile({ icon, label, image }: { icon: React.ReactNode; label: string; image?: string }) {
  return (
    <div className="rounded-xl border bg-surface p-2 md:p-3">
      <div className="flex items-center gap-1.5 text-[9px] text-foreground md:gap-2 md:text-xs">
        <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground md:size-6">{icon}</span>
        {label}
      </div>
      <ImageHolder src={image} alt={`Business card ${label.toLowerCase()}`} className="mt-3 aspect-[85/55]" compact />
    </div>
  );
}

/** Shows the image when set; otherwise a soft placeholder ready for an upload. */
export function ImageHolder({ src, alt, className, compact }: { src?: string; alt: string; className?: string; compact?: boolean }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- static marketing image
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

/** Stepped frosted blocks in the lower corners. */
function GlassBlocks({ side }: { side: "left" | "right" }) {
  const left = side === "left";
  return (
    <div aria-hidden className={cn("absolute bottom-0 -z-10 h-[310px] w-[46%] md:h-[460px] md:w-[380px]", left ? "left-0" : "right-0")}>
      <div className={cn("glass absolute bottom-0 h-[280px] w-[45%] rounded-t-[1.25rem] md:h-[440px] md:w-[150px] md:rounded-t-[2rem]", left ? "left-0 rounded-tl-none" : "right-0 rounded-tr-none")} />
      <div className={cn("glass absolute bottom-0 h-[230px] w-[72%] rounded-t-[1.25rem] md:h-[360px] md:w-[250px] md:rounded-t-[2rem]", left ? "left-0" : "right-0")} />
      <div className={cn("glass absolute bottom-0 h-[180px] w-full rounded-t-[1.25rem] md:h-[280px] md:w-[350px] md:rounded-t-[2rem]", left ? "left-0" : "right-0")} />
    </div>
  );
}
