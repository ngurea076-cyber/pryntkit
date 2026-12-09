import { Link } from "react-router-dom";
import { Logo } from "./logo";

const links = [
  { href: "/about", label: "About" },
  { href: "/blog", label: "Blog" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/pricing", label: "Pricing" },
  { href: "/offers", label: "Offers" },
  // { href: "/printing", label: "Printing" }, // PHASE 2 (printing)
  // { href: "/delivery", label: "Delivery & pickup" }, // PHASE 2 (printing)
  { href: "/faqs", label: "FAQs" },
  { href: "/contact", label: "Contact" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refunds", label: "Refunds" },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-8 border-t bg-surface">
      <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-10 sm:px-8 lg:grid-cols-[auto_1fr] lg:items-center">
        <div className="grid gap-2">
          <Logo />
          <p className="text-xs text-muted-foreground">Design templates for Kenya. {/* PHASE 2 (printing): "Design templates and printing in Kenya." */}</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-1 gap-y-1 lg:justify-end">
          {links.map((l) => (
            <Link
              key={l.href}
              to={l.href}
              className="rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-primary-text"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-[1440px] px-4 py-5 text-xs text-muted-foreground sm:px-8">© {new Date().getFullYear()} PryntKit. All rights reserved.</p>
      </div>
    </footer>
  );
}
