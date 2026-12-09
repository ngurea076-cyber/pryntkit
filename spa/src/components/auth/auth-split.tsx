import { ArrowLeft, ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthIllustration } from "@/components/auth/auth-illustration";

/**
 * Split auth card (inside the normal site layout): form on the left, a PryntKit brand panel on the right.
 * Used by Sign in and Sign up.
 */
// All auth cards share one desktop height (lg:min-h, sized for Sign Up, the tallest) so moving
// between Sign in / Sign up / Forgot / Reset does not make the page jump.
export function AuthSplit({
  title,
  subtitle,
  switchText,
  switchLabel,
  switchTo,
  panelHeading = "Make it yours",
  panelMessage = "Pick a template, fill in a short form and download print-ready files in minutes.",
  children,
}: {
  title: string;
  subtitle: ReactNode;
  switchText: string;
  switchLabel: string;
  switchTo: string;
  /** Short message under the illustration. */
  panelHeading?: string;
  panelMessage?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const back = () => (window.history.length > 1 ? navigate(-1) : navigate("/"));

  return (
    <div className="flex justify-center px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid w-full max-w-[1240px] overflow-hidden rounded-[5px] border border-border bg-white shadow-card lg:min-h-[720px] lg:grid-cols-[1.05fr_1fr]">
        {/* Form side */}
        <div className="flex flex-col px-6 py-6 sm:px-12 lg:px-16 xl:px-24">
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={back}
              className="grid size-11 place-items-center rounded-full border border-border text-foreground transition-colors hover:border-primary hover:text-primary-text"
              aria-label="Go back"
            >
              <ArrowLeft className="size-4" />
            </button>
            <p className="text-sm text-foreground">
              {switchText}{" "}
              <Link to={switchTo} className="border-b border-primary/40 pb-0.5 font-medium text-primary-text hover:border-primary">
                {switchLabel}
              </Link>
            </p>
          </div>

          <div className="pk-rise mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-6">
            <div className="mb-6 grid gap-1.5">
              <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-[40px]">{title}</h1>
              <p className="text-[15px] text-muted-foreground">{subtitle}</p>
            </div>
            {children}
          </div>

        </div>

        {/* Brand side */}
        <BrandPanel heading={panelHeading} message={panelMessage} />
      </div>
    </div>
  );
}

function BrandPanel({ heading, message }: { heading: string; message: string }) {
  return (
    <div className="relative hidden overflow-hidden bg-[#04ABEF] lg:block">
      <img src="/images/main-logo-light.svg" alt="PryntKit" className="absolute top-8 left-8 z-10 h-10 w-auto max-w-[180px] object-contain" />
      {/* Layered angled shapes in brand blues */}
      <div aria-hidden className="absolute -top-24 left-[-10%] h-72 w-[130%] -rotate-[8deg] rounded-[3rem] bg-[#0b1b3f]/55" />
      <div aria-hidden className="absolute top-24 -right-20 h-64 w-80 rotate-[8deg] rounded-[3rem] bg-white/10" />
      <div aria-hidden className="absolute -bottom-40 -left-24 h-[460px] w-[640px] -rotate-[35deg] rounded-[4rem] bg-[#51BCFF]" />
      <div aria-hidden className="absolute -bottom-24 right-[-30%] h-[420px] w-[620px] rotate-[25deg] rounded-[4rem] bg-[#04ABEF]/80" />
      <div aria-hidden className="bg-grid-pattern absolute inset-0 opacity-60" />

      <div className="relative flex h-full flex-col items-center justify-center gap-6 px-10 py-10 text-center">
        <AuthIllustration />
        <div className="pk-rise grid max-w-sm gap-2 text-white [text-shadow:0_2px_14px_rgb(11_27_63/0.45)]">
          <p className="text-3xl font-semibold tracking-tight">{heading}</p>
          <p className="text-[15px] leading-relaxed text-white/85">{message}</p>
        </div>
      </div>
    </div>
  );
}

/** Primary submit button paired with the Google icon button when offered. */
export function AuthActions({ label, loading, google }: { label: string; loading?: boolean; google?: ReactNode }) {
  return (
    <div className={google ? "grid grid-cols-[minmax(0,1fr)_56px] items-center gap-3 pt-2" : "pt-2"}>
      <button
        type="submit"
        disabled={loading}
        className="group inline-flex h-14 w-full min-w-0 items-center justify-between gap-2 rounded-full bg-primary pr-2 pl-4 text-[15px] font-semibold text-primary-foreground shadow-[0_12px_30px_-10px_rgb(4_171_239/0.45)] transition-colors hover:bg-primary-hover disabled:opacity-70 sm:gap-4 sm:pl-6"
      >
        <span className="min-w-0 flex-1 text-center">{loading ? "Please wait…" : label}</span>
        <span className="grid size-10 place-items-center rounded-full bg-white/20 transition-transform group-hover:translate-x-0.5">
          <ArrowRight className="size-4" />
        </span>
      </button>
      {google}
    </div>
  );
}
