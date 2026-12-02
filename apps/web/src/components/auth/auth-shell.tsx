import type { ReactNode } from "react";
import Link from "next/link";
import { LogoMark } from "@/components/layout/logo";

/** Minimal, centred single-column layout for authentication screens. */
export function AuthShell({
  title,
  description,
  children,
  footer,
  layout = "centered",
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  layout?: "centered" | "split";
}) {
  if (layout === "split") {
    return (
      <section className="motion-safe:animate-[auth-page-enter_350ms_ease-in-out_both] mx-auto w-full max-w-[1280px] px-3 py-5 sm:px-6 sm:py-8 lg:px-8">
        <div className="grid overflow-hidden rounded-[1.5rem] border border-border bg-card text-card-foreground shadow-[0_24px_70px_-36px_rgb(11_27_63/0.22)] md:min-h-[720px] md:grid-cols-[0.95fr_1.05fr] md:rounded-[1.75rem]">
          <aside className="relative isolate hidden min-h-[330px] flex-col justify-between overflow-hidden bg-gradient-to-br from-[#edf3ff] via-[#f8faff] to-[#dfe9ff] p-5 text-foreground md:flex md:min-h-[720px] md:p-9 lg:p-11">
            <svg aria-hidden viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
              <defs>
                <linearGradient id="auth-sky" x1="0" y1="0" x2="0.85" y2="1">
                  <stop stopColor="#f5f8ff" />
                  <stop offset="0.48" stopColor="#dce8ff" />
                  <stop offset="1" stopColor="#b8cef8" />
                </linearGradient>
                <linearGradient id="auth-ridge-back" x1="0" y1="0" x2="1" y2="1">
                  <stop stopColor="#93b1ed" />
                  <stop offset="1" stopColor="#6f8ed0" />
                </linearGradient>
                <linearGradient id="auth-ridge-front" x1="0" y1="0" x2="0.8" y2="1">
                  <stop stopColor="#7e9bd9" />
                  <stop offset="1" stopColor="#d7e3fc" />
                </linearGradient>
                <radialGradient id="auth-sun" cx="0" cy="0" r="1" gradientTransform="matrix(560 520 -490 526 632 200)" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#ffffff" stopOpacity=".95" />
                  <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
                </radialGradient>
              </defs>
              <path fill="url(#auth-sky)" d="M0 0h800v1000H0z" />
              <path fill="url(#auth-sun)" d="M0 0h800v1000H0z" />
              <circle cx="602" cy="220" r="138" fill="#ffffff" fillOpacity=".48" />
              <path d="M0 565 170 496l132 34 178-131 151 99 169-62v564H0z" fill="url(#auth-ridge-back)" fillOpacity=".7" />
              <path d="m0 680 168-88 140 24 155-95 155 85 182-63v457H0z" fill="#b7caf2" fillOpacity=".88" />
              <path d="m0 742 143-50 166 61 178-90 133 49 180-56v344H0z" fill="url(#auth-ridge-front)" />
            </svg>
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-white/85 via-white/15 to-white/30" />

            <div className="relative z-10 flex items-center justify-between gap-3">
              <Link href="/" aria-label="PryntKit home" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
                <span className="flex size-9 items-center justify-center rounded-xl bg-white/80 ring-1 ring-primary/10 backdrop-blur-sm">
                  <LogoMark className="size-7" />
                </span>
                PryntKit
              </Link>
            </div>

            <div className="relative z-10 mt-16 max-w-md md:mt-auto md:pt-24">
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-primary/75 sm:text-xs">Design · Personalize · Print</p>
              <h2 className="mt-3 text-3xl leading-[1.06] font-medium tracking-tight text-foreground sm:text-4xl lg:text-[46px]">
                Make something worth keeping.
              </h2>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground sm:text-base">
                Start with a template, make it yours and bring your idea to life.
              </p>
              <div className="mt-6 flex items-center gap-2" aria-label="Three simple steps">
                <span className="h-1 w-8 rounded-full bg-primary" />
                <span className="h-1 w-5 rounded-full bg-primary/35" />
                <span className="h-1 w-5 rounded-full bg-primary/20" />
              </div>
            </div>
          </aside>

          <div className="flex items-center justify-center bg-background p-6 text-foreground sm:p-10 md:px-9 md:py-12 lg:px-14">
            <div className="grid w-full max-w-sm gap-6">
              <div className="grid gap-2">
                <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">{title}</h1>
                {description && <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>}
              </div>
              {children}
              {footer && <div className="border-t border-border pt-5 text-center text-sm text-muted-foreground">{footer}</div>}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="flex justify-center px-5 py-16 sm:py-24">
      <div className="grid w-full max-w-sm gap-8">
        <div className="grid gap-2">
          <h1 className="text-[32px] font-medium">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {children}
        {footer && <div className="border-t pt-6 text-center text-sm text-muted-foreground">{footer}</div>}
      </div>
    </div>
  );
}
