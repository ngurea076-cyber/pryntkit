import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { getSetting } from "@/lib/settings";

/** PryntKit mark: three stacked print sheets in brand blues, with the wordmark beside it. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect x="9" y="3" width="18" height="22" rx="4" fill="#51bcff" transform="rotate(12 18 14)" />
      <rect x="7" y="5" width="18" height="22" rx="4" fill="#04abef" transform="rotate(5 16 16)" />
      <rect x="5" y="7" width="18" height="22" rx="4" fill="#04abef" />
      <path d="M10 13h8M10 17h8M10 21h5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  useEffect(() => { let active = true; void getSetting("home.hero").then((setting) => { if (active) setLogoUrl(setting.logo ?? null); }); return () => { active = false; }; }, []);
  return (
    <Link
      to="/"
      aria-label="PryntKit home"
      className={`flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground ${className ?? ""}`}
    >
      <img src={logoUrl || "/images/main-logo.svg"} alt="" className="h-8 w-auto max-w-[150px] object-contain" />
    </Link>
  );
}
