import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import { ArrowRight, Download, ImageIcon, LayoutTemplate, PenLine, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

/** Hero preview card images (Admin → Homepage). A placeholder shows until an image is set. */
export interface HeroImages {
  left: string | null;
  center: string | null;
  right: string | null;
}

export function Hero({ images }: { images: HeroImages }) {
  const HERO_IMAGES = { left: images.left ?? undefined, center: images.center ?? undefined, right: images.right ?? undefined };
  return (
    <section className="px-3 pt-1 sm:px-4">
      <div className="bg-brand-gradient relative isolate overflow-hidden rounded-[2rem] sm:rounded-[2.5rem]">
        {/* Faint grid, fading out towards the bottom. */}
        <div aria-hidden className="bg-grid-pattern absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_30%,transparent_85%)]" />
        <GlassBlocks side="left" />
        <GlassBlocks side="right" />

        <div className="mx-auto flex max-w-4xl flex-col items-center px-6 pt-20 text-center text-white sm:pt-28">
          <h1 className="text-[40px] leading-[1.08] font-medium tracking-tight sm:text-6xl lg:text-[76px] lg:leading-[1.05]">
            Ready-Made Designs, Made Yours in Minutes
          </h1>
          <p className="mt-6 max-w-2xl text-[15px] leading-relaxed text-white/90 sm:text-base">
            Professionally designed posters, flyers, business cards, invitations and certificates. Pick a template, add your
            details and download. No design skills needed.
          </p>
          <Button asChild variant="white" size="lg" className="mt-10 h-14 px-9 text-base">
            <Link to="/templates">Browse Templates — It&apos;s Free</Link>
          </Button>
        </div>

        {/* Floating preview cards, cut off by the bottom edge of the panel. */}
        <div className="relative mx-auto mt-16 h-[230px] max-w-[1400px] sm:mt-20 sm:h-[330px]">
          <Bezel className="absolute top-[72px] right-[calc(50%+136px)] w-[300px] sm:top-28 sm:right-auto sm:left-12 sm:w-[400px] lg:w-[420px]">
            <p className="text-sm text-muted-foreground">Business Cards</p>
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="text-[26px] tracking-tight text-foreground sm:text-[34px]">
                85 × 55 <span className="text-sm text-muted-foreground italic">mm</span>
              </p>
              <Pill>Free</Pill>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <MiniTile icon={<LayoutTemplate className="size-3.5" />} label="Front" image={HERO_IMAGES.left} />
              <MiniTile icon={<LayoutTemplate className="size-3.5" />} label="Back" />
            </div>
          </Bezel>

          <Bezel className="absolute top-0 left-1/2 w-[232px] -translate-x-1/2 sm:w-[400px]">
            <CardHeader icon={<Sparkles className="size-4" />} title="Featured Design" />
            <p className="mt-4 text-sm text-muted-foreground sm:mt-5">Event Poster</p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="text-[26px] tracking-tight text-foreground sm:text-[34px]">
                A3 <span className="text-sm text-muted-foreground italic">print-ready</span>
              </p>
              <Pill>Free</Pill>
            </div>
            <ImageHolder src={HERO_IMAGES.center} alt="Featured poster design" className="mt-5 aspect-[4/3]" />
          </Bezel>

          <Bezel className="absolute top-[72px] left-[calc(50%+136px)] w-[300px] sm:top-28 sm:left-auto sm:right-12 sm:w-[400px] lg:w-[420px]">
            <CardHeader icon={<Download className="size-4" />} title="Instant Download" />
            <div className="mt-5 flex items-center justify-between rounded-full border bg-surface px-2 py-2">
              <StepDot icon={<LayoutTemplate className="size-3.5" />} />
              <span className="h-px flex-1 border-t border-dashed border-input" />
              <StepDot icon={<PenLine className="size-3.5" />} active />
              <span className="h-px flex-1 border-t border-dashed border-input" />
              <StepDot icon={<Download className="size-3.5" />} />
            </div>
            <p className="mt-5 text-sm text-muted-foreground">Formats</p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="text-[26px] tracking-tight text-foreground sm:text-[34px]">PDF · PNG</p>
              <Pill>HD</Pill>
            </div>
            <ImageHolder src={HERO_IMAGES.right} alt="Downloaded design files" className="mt-5 aspect-[16/7]" />
          </Bezel>
        </div>
      </div>

      <div className="flex justify-center pt-5 sm:hidden">
        <Link to="/templates" className="inline-flex items-center gap-1 text-sm font-medium text-primary">
          Browse all templates <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  );
}

/** White card inside a translucent frame (the double-edge look). */
function Bezel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-[1.75rem] bg-white/55 p-1.5 shadow-float ring-1 ring-white/70 backdrop-blur", className)}>
      <div className="rounded-[1.4rem] border border-border bg-white p-4 sm:p-6">{children}</div>
    </div>
  );
}

function CardHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_14px_-6px_rgb(11_79_217/0.8)]">
        {icon}
      </span>
      <span className="text-[15px] text-foreground sm:text-base">{title}</span>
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
        "flex size-8 items-center justify-center rounded-full",
        active ? "bg-primary text-primary-foreground" : "bg-white text-primary ring-1 ring-border",
      )}
    >
      {icon}
    </span>
  );
}

function MiniTile({ icon, label, image }: { icon: React.ReactNode; label: string; image?: string }) {
  return (
    <div className="rounded-xl border bg-surface p-3">
      <div className="flex items-center gap-2 text-xs text-foreground">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">{icon}</span>
        {label}
      </div>
      <ImageHolder src={image} alt={`Business card ${label.toLowerCase()}`} className="mt-3 aspect-[85/55]" compact />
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
  const block = "glass-block absolute bottom-0 rounded-t-[1.5rem] sm:rounded-t-[2rem]";
  return (
    <div
      aria-hidden
      className={cn("absolute bottom-0 -z-10 h-[300px] w-[230px] origin-bottom sm:h-[460px] sm:w-[380px]", left ? "left-0" : "right-0")}
    >
      <div className={cn(block, "h-[285px] w-[90px] sm:h-[440px] sm:w-[150px]", left ? "left-0 rounded-tl-none" : "right-0 rounded-tr-none")} />
      <div className={cn(block, "h-[235px] w-[150px] sm:h-[360px] sm:w-[250px]", left ? "left-0" : "right-0")} />
      <div className={cn(block, "h-[180px] w-[215px] sm:h-[280px] sm:w-[350px]", left ? "left-0" : "right-0")} />
    </div>
  );
}
