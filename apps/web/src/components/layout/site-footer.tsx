import { Facebook, Instagram, Linkedin, Twitter, Youtube } from "lucide-react";
import Link from "next/link";
import { LogoMark } from "./logo";

const categories = [
  ["Posters", "posters"],
  ["Flyers", "flyers"],
  ["Business cards", "business-cards"],
  ["Invitations", "invitations"],
  ["Certificates", "certificates"],
  ["Banners", "banners"],
  ["Menus", "menus"],
  ["Stickers", "stickers"],
] as const;

const quickLinks = [
  { href: "/templates", label: "All templates" },
  { href: "/bundles", label: "Bundles" },
  { href: "/dashboard/designs", label: "My designs" },
  { href: "/dashboard/purchases", label: "My purchases" },
  { href: "/offers", label: "Offers" },
] as const;

const resources = [
  { href: "/faqs", label: "Frequently asked questions" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/contact", label: "Contact support" },
  { href: "/privacy", label: "Privacy policy" },
  { href: "/terms", label: "Terms of service" },
] as const;

const socialIcons = [Facebook, Instagram, Youtube, Linkedin, Twitter];

export function SiteFooter() {
  return (
    <footer className="relative mt-8 overflow-hidden" style={{ backgroundColor: "#292b30", color: "#ffffff" }}>
      <div className="relative mx-auto grid max-w-[1440px] grid-cols-2 gap-x-5 gap-y-9 overflow-hidden px-5 py-10 sm:px-8 sm:py-12 lg:grid-cols-[1.35fr_1fr_0.85fr_1fr] lg:gap-12 lg:py-14">
        <div className="col-span-2 max-w-sm lg:col-span-1">
          <Link href="/" aria-label="PryntKit home" className="inline-flex items-center gap-2" style={{ color: "#ffffff" }}>
            <LogoMark className="size-8" />
            <span className="text-lg font-semibold tracking-tight">PryntKit</span>
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-200">Design templates for businesses, events, and the moments worth sharing.</p>
          <a href="mailto:support@pryntkit.co.ke" className="mt-2 inline-flex text-sm font-medium text-[#51BCFF] transition-colors hover:text-[#04ABEF]">support@pryntkit.co.ke</a>
          <div className="mt-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">Follow us</p>
            <div aria-label="Social media" className="mt-3 flex gap-2">
              {socialIcons.map((Icon, index) => <span key={index} className="grid size-8 place-items-center rounded-full border border-white/25 bg-white/5 text-white transition-colors hover:border-[#EE008E] hover:bg-[#EE008E] hover:text-white" aria-hidden="true"><Icon className="size-4" /></span>)}
            </div>
          </div>
        </div>

        <FooterColumn title="Browse by categories">
          {categories.map(([label, slug]) => <FooterLink key={slug} href={`/templates?category=${slug}`}>{label}</FooterLink>)}
        </FooterColumn>

        <FooterColumn title="Quick links">
          {quickLinks.map((item) => <FooterLink key={item.href} href={item.href}>{item.label}</FooterLink>)}
        </FooterColumn>

        <FooterColumn title="Resources" className="col-span-2 lg:col-span-1">
          {resources.map((item) => <FooterLink key={item.href} href={item.href}>{item.label}</FooterLink>)}
        </FooterColumn>
      </div>

      <div className="relative border-t border-white/15 px-5 py-4 sm:px-8">
        <div className="mx-auto flex max-w-[1440px] justify-center text-center text-xs text-slate-300">
          <p>&copy; {new Date().getFullYear()} PryntKit. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return <nav aria-label={title} className={`min-w-0 ${className ?? ""}`}><h2 className="text-xs font-semibold text-white">{title}</h2><ul className="mt-4 grid gap-3">{children}</ul></nav>;
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <li><Link href={href} className="text-[13px] text-slate-200 transition-colors hover:text-white">{children}</Link></li>;
}
