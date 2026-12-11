import { cn } from "@pryntkit/ui/lib/utils";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ChevronDown, ChevronRight, CircleUser, Crop, Eraser, Image, Layers, Menu, Palette, QrCode, Scissors, Search, Sparkles, Type, Wand2, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import type { CategorySummary } from "@/lib/catalog";
import type { Bundle } from "@/lib/bundles";
import { formatKsh } from "@/lib/api";
import { Logo } from "./logo";
import { UserMenu } from "./user-menu";

interface HeaderUser {
  name: string;
  email: string;
  isStaff: boolean;
}

/** Menu order: Templates (category panel) · Bundles · Tools (tool cards panel) · Printing · How it works · API docs. */
const bundlesLink = { href: "/bundles", label: "Bundles" } as const;
const howItWorksLink = { href: "/#how-it-works", label: "How it works" } as const;
const apiDocsLink = { href: "/developers", label: "API docs" } as const;

/** A tool from Admin → Tools. `href: null` = not released yet ("Coming soon", not clickable). */
export interface HeaderTool {
  id: string;
  label: string;
  description: string;
  icon: string;
  href: string | null;
}

const TOOL_ICONS: Record<string, typeof Eraser> = {
  eraser: Eraser,
  sparkles: Sparkles,
  image: Image,
  wand: Wand2,
  scissors: Scissors,
  palette: Palette,
  qr: QrCode,
  type: Type,
  crop: Crop,
  layers: Layers,
};

function ComingSoon() {
  return <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-primary-text">Coming soon</span>;
}

const browseLinks = [
  { href: "/templates", label: "All templates" },
  { href: "/templates?access=free", label: "Free templates" },
  { href: "/templates?access=premium", label: "Premium templates" },
  { href: "/templates?sort=newest", label: "New arrivals" },
  { href: "/offers", label: "Offers" },
] as const;

const navItem =
  "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-4 py-2 text-[15px] text-muted-foreground transition-colors duration-200 hover:text-primary-text focus-visible:text-primary-text outline-none";
const mobileItem =
  "flex items-center justify-between rounded-xl px-3 py-3 font-medium transition-colors hover:bg-secondary hover:text-primary-text";
const iconItem =
  "flex size-10 items-center justify-center rounded-full text-foreground transition-colors duration-200 hover:bg-secondary hover:text-primary-text outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40";

export function HeaderBar({
  user,
  categories,
  tools,
  bundles = [],
  announcement,
  hideWorkspaceActions = false,
}: {
  user: HeaderUser | null;
  categories: CategorySummary[];
  /** Tools menu (Admin → Tools). */
  tools: HeaderTool[];
  /** Bundles panel (hover menu like Templates). */
  bundles?: Bundle[];
  /** Optional announcement bar rendered above the navigation (from admin-managed banners). */
  announcement?: React.ReactNode;
  /** Dashboard already has workspace navigation and profile controls. */
  hideWorkspaceActions?: boolean;
}) {
  const pathname = useLocation().pathname;
  /** Which hover panel is open under the header. */
  const [panel, setPanel] = useState<"templates" | "bundles" | "tools" | null>(null);
  const panelOpen = panel !== null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileSubmenu, setMobileSubmenu] = useState<"templates" | "bundles" | "tools" | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Close menus on navigation.
  useEffect(() => {
    setPanel(null);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPanel(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen]);

  const openPanel = (which: "templates" | "bundles" | "tools") => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setPanel(which);
  };
  /** Keeps whichever panel is open while the pointer moves into it. */
  const keepPanel = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };
  const scheduleClose = () => {
    closeTimer.current = setTimeout(() => setPanel(null), 150);
  };

  return (
    <header
      className="sticky top-0 z-40 w-full border-b border-border/70 bg-white"
      onMouseLeave={scheduleClose}
    >
      <div className="flex min-h-8 items-center justify-center gap-1 whitespace-nowrap bg-[#292b30] px-2 py-1 text-center text-[10px] font-medium leading-tight text-white sm:gap-1.5 sm:px-3 sm:text-xs">
        <span>Beta testing: found an issue?</span>
        <Link to="/contact?topic=other" className="text-[#51BCFF] underline underline-offset-2 hover:text-[#04ABEF]">Report it to support</Link>
        <span>.</span>
      </div>
      {announcement}
      <div className="mx-auto grid h-[72px] max-w-[1440px] grid-cols-[1fr_auto] items-center gap-4 px-4 sm:px-8 lg:h-20 lg:grid-cols-[1fr_auto_1fr]">
        <Logo />

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <button
            type="button"
            className={cn(navItem, panel === "templates" && "text-primary-text")}
            aria-expanded={panel === "templates"}
            aria-controls="templates-panel"
            onMouseEnter={() => openPanel("templates")}
            onClick={() => openPanel("templates")}
          >
            Templates
            <ChevronDown className={cn("ml-1 size-4 transition-transform", panel === "templates" && "rotate-180")} aria-hidden />
          </button>
          <button
            type="button"
            className={cn(navItem, panel === "bundles" && "text-primary-text")}
            aria-expanded={panel === "bundles"}
            aria-controls="bundles-panel"
            onMouseEnter={() => openPanel("bundles")}
            onClick={() => openPanel("bundles")}
          >
            {bundlesLink.label}
            <ChevronDown className={cn("ml-1 size-4 transition-transform", panel === "bundles" && "rotate-180")} aria-hidden />
          </button>
          <button
            type="button"
            className={cn(navItem, "inline-flex items-center gap-1", panel === "tools" && "text-primary-text")}
            aria-expanded={panel === "tools"}
            aria-controls="tools-panel"
            onMouseEnter={() => openPanel("tools")}
            onClick={() => openPanel("tools")}
          >
            Tools
            <ChevronDown className={cn("size-4 transition-transform", panel === "tools" && "rotate-180")} aria-hidden />
          </button>
          <Link to="/printing" className={navItem} onMouseEnter={scheduleClose}>Printing</Link>
          <Link to={howItWorksLink.href} className={navItem} onMouseEnter={scheduleClose}>
            {howItWorksLink.label}
          </Link>
          <Link to={apiDocsLink.href} className={navItem} onMouseEnter={scheduleClose}>
            {apiDocsLink.label}
          </Link>
        </nav>

        <div className="flex items-center justify-end gap-3 sm:gap-2">
          {!hideWorkspaceActions && <>
            <Link to="/templates" aria-label="Search templates" className={cn(iconItem, "hidden sm:flex")}>
              <Search className="size-5" strokeWidth={1.75} />
            </Link>
            {user ? (
              <UserMenu name={user.name} email={user.email} showAdmin={user.isStaff} />
            ) : (
              <Link to="/sign-in" aria-label="Sign in" className={cn(iconItem, "hidden sm:flex")}>
                <CircleUser className="size-5" strokeWidth={1.75} />
              </Link>
            )}
          </>}
          <Link
            to="/templates"
            className="ml-2 hidden h-12 items-center rounded-full bg-primary px-7 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary-hover lg:inline-flex"
          >
            Start creating
          </Link>
          <button
            type="button"
            aria-label="Open menu"
            className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary-hover lg:hidden"
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="size-5" />
          </button>
        </div>
      </div>

      {/* Templates panel (category menu) */}
      <div
        id="templates-panel"
        hidden={panel !== "templates"}
        onMouseEnter={keepPanel}
        className="absolute inset-x-0 top-full hidden border-b bg-background lg:block"
      >
        <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_220px] gap-10 px-8 py-10">
          <ul className="grid grid-cols-5 gap-x-6 gap-y-8">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link to={`/templates?category=${c.slug}`} className="group grid gap-3 text-center">
                  <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-surface p-3">
                    {c.coverUrl && (
                      <img
                        src={c.coverUrl}
                        alt=""
                        className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-105"
                      />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-medium">{c.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.templateCount} {c.templateCount === 1 ? "template" : "templates"}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <ul className="grid content-start gap-3 border-l pl-8 text-sm">
            {browseLinks.map((l) => (
              <li key={l.href}>
                <Link to={l.href} className="font-medium hover:text-primary-text">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Bundles panel (bundle cards) */}
      <div id="bundles-panel" hidden={panel !== "bundles"} onMouseEnter={keepPanel} className="absolute inset-x-0 top-full hidden border-b bg-background lg:block">
        <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_220px] gap-10 px-8 py-10">
          <ul className="grid grid-cols-4 gap-x-6 gap-y-8">
            {bundles.length === 0 &&
              [0, 1, 2, 3].map((i) => (
                <li key={i} aria-hidden className="grid gap-3">
                  <div className="aspect-[4/3] animate-pulse rounded-lg bg-surface" />
                  <div className="mx-auto h-3 w-2/3 animate-pulse rounded bg-surface" />
                </li>
              ))}
            {bundles.slice(0, 8).map((b) => (
              <li key={b.slug}>
                <BundleCard bundle={b} />
              </li>
            ))}
          </ul>
          <div className="grid content-start gap-3 border-l pl-8 text-sm">
            <p className="font-medium">Template bundles</p>
            <p className="text-muted-foreground">Related templates together at one price.</p>
            <Link to="/bundles" className="font-medium text-primary-text hover:underline">
              All bundles
            </Link>
            <Link to="/offers" className="font-medium hover:text-primary-text">
              Offers
            </Link>
            <Link to="/templates?access=free" className="font-medium hover:text-primary-text">
              Free templates
            </Link>
          </div>
        </div>
      </div>

      {/* Tools panel (tool cards) */}
      <div id="tools-panel" hidden={panel !== "tools"} onMouseEnter={keepPanel} className="absolute inset-x-0 top-full hidden border-b bg-background lg:block">
        <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_260px] gap-10 px-8 py-10">
          <ul className="grid grid-cols-4 gap-6">
            {tools.map((t) => (
              <li key={t.label}>
                <ToolCard tool={t} />
              </li>
            ))}
          </ul>
          <div className="grid content-start gap-3 border-l pl-8 text-sm">
            <p className="font-medium">Design tools</p>
            <p className="text-muted-foreground">Handy tools to get your photos and files ready for print. More are on the way.</p>
            <Link to="/contact" className="font-medium text-primary-text hover:underline">
              Suggest a tool
            </Link>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm" />
          <DialogPrimitive.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col overflow-y-auto bg-background p-6 outline-none">
            <div className="mb-6 flex items-center justify-between">
              <Logo />
              <DialogPrimitive.Close className={iconItem} aria-label="Close menu">
                <X className="size-5" />
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">Site navigation</DialogPrimitive.Description>
            {/* Expandable destinations share one open submenu at a time. */}
            <nav aria-label="Mobile" className="flex min-h-0 flex-1 flex-col">
              <div className="grid gap-1">
              <MobileSubmenu title="Templates" id="mobile-templates" open={mobileSubmenu === "templates"} onToggle={() => setMobileSubmenu((current) => current === "templates" ? null : "templates")}>
                {browseLinks.map((l) => <MobileMenuLink key={l.href} href={l.href} onNavigate={() => setMenuOpen(false)}>{l.label}</MobileMenuLink>)}
              </MobileSubmenu>
              <MobileSubmenu title="Bundles" id="mobile-bundles" open={mobileSubmenu === "bundles"} onToggle={() => setMobileSubmenu((current) => current === "bundles" ? null : "bundles")}>
                <MobileMenuLink href="/bundles" onNavigate={() => setMenuOpen(false)}>All bundles</MobileMenuLink>
                <MobileMenuLink href="/offers" onNavigate={() => setMenuOpen(false)}>Offers</MobileMenuLink>
              </MobileSubmenu>
              <MobileSubmenu title="Tools" id="mobile-tools" open={mobileSubmenu === "tools"} onToggle={() => setMobileSubmenu((current) => current === "tools" ? null : "tools")}>
                {tools.map((t) => <li key={t.label}>{t.href ? <Link to={t.href} onClick={() => setMenuOpen(false)} className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm hover:bg-secondary hover:text-primary-text">{t.label}</Link> : <span className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-muted-foreground">{t.label}<ComingSoon /></span>}</li>)}
              </MobileSubmenu>
              <Link to="/printing" className={mobileItem} onClick={() => setMenuOpen(false)}>Printing</Link>
              <Link to={howItWorksLink.href} className={mobileItem} onClick={() => setMenuOpen(false)}>{howItWorksLink.label}</Link>
              <Link to={apiDocsLink.href} className={mobileItem} onClick={() => setMenuOpen(false)}>{apiDocsLink.label}</Link>
              </div>
              <div className="mt-auto grid gap-3 border-t pt-5">
                <Link
                  to="/templates"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-12 items-center justify-center rounded-full bg-primary font-medium text-primary-foreground hover:bg-primary-hover"
                >
                  Start creating
                </Link>
                {user ? (
                  <Link to="/dashboard" className="block rounded-xl px-3 py-3 font-medium hover:bg-secondary hover:text-primary-text">
                    My dashboard
                  </Link>
                ) : (
                  <>
                    <Link to="/sign-in" className="block rounded-xl px-3 py-3 font-medium hover:bg-secondary hover:text-primary-text">
                      Sign in
                    </Link>
                    <Link to="/sign-up" className="block rounded-xl px-3 py-3 font-medium hover:bg-secondary hover:text-primary-text">
                      Create account
                    </Link>
                  </>
                )}
              </div>
            </nav>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </header>
  );
}

/** Tool card for the Tools panel: illustration, name and description. Unreleased tools are not links. */
function ToolCard({ tool }: { tool: HeaderTool }) {
  const Icon = TOOL_ICONS[tool.icon] ?? Sparkles;
  const body = (
    <>
      <div className="bg-brand-gradient-soft relative flex aspect-[4/3] items-center justify-center rounded-xl border">
        <span className="flex size-16 items-center justify-center rounded-full bg-gradient-to-b from-primary to-accent text-primary-foreground shadow-[0_10px_24px_-10px_rgb(4_171_239/0.9)]">
          <Icon className="size-7" strokeWidth={1.75} />
        </span>
        {!tool.href && (
          <span className="absolute top-3 right-3">
            <ComingSoon />
          </span>
        )}
      </div>
      <div className="mt-3 grid gap-0.5">
        <span className="text-sm font-medium text-foreground">{tool.label}</span>
        <span className="text-xs text-muted-foreground">{tool.description}</span>
      </div>
    </>
  );
  return tool.href ? (
    <Link to={tool.href} className="group block rounded-2xl p-2 transition-colors hover:bg-secondary">
      {body}
    </Link>
  ) : (
    <div aria-disabled className="block cursor-default rounded-2xl p-2">
      {body}
    </div>
  );
}

function MobileSubmenu({ title, id, open, onToggle, children }: { title: string; id: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className={cn(mobileItem, "w-full", open && "text-primary-text")}>
        {title}
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <ul id={id} hidden={!open} className="mt-1 mb-2 ml-3 grid gap-1 border-l pl-3">{children}</ul>
    </div>
  );
}

function MobileMenuLink({ href, onNavigate, children }: { href: string; onNavigate: () => void; children: React.ReactNode }) {
  return <li><Link to={href} onClick={onNavigate} className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm hover:bg-secondary hover:text-primary-text">{children}</Link></li>;
}

/** Bundle card for the Bundles panel: cover (or a branded stack), name, size and price. */
function BundleCard({ bundle: b }: { bundle: Bundle }) {
  const count = b.templates.length;
  return (
    <Link to={`/bundles/${b.slug}`} className="group grid gap-3">
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-surface p-3">
        {b.coverUrl ? (
          <img src={b.coverUrl} alt="" className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-105" />
        ) : (
          <div aria-hidden className="relative h-[70%] w-[46%] transition-transform duration-300 group-hover:scale-105">
            <span className="absolute inset-0 translate-x-3 rotate-[10deg] rounded-md bg-sky shadow-sm" />
            <span className="absolute inset-0 translate-x-1.5 rotate-[4deg] rounded-md bg-accent shadow-sm" />
            <span className="absolute inset-0 grid place-items-center rounded-md bg-primary text-primary-foreground shadow-md">
              <span className="text-center leading-tight">
                <span className="block text-2xl font-semibold">{count}</span>
                <span className="block text-[10px] tracking-wide uppercase opacity-80">templates</span>
              </span>
            </span>
          </div>
        )}
        {b.savingsCents > 0 && (
          <span className="absolute top-2 left-2 rounded-full bg-success px-2 py-0.5 text-[10px] font-semibold text-white">
            Save {formatKsh(b.savingsCents)}
          </span>
        )}
      </div>
      <div className="text-center">
        <div className="text-sm font-medium group-hover:text-primary-text">{b.title}</div>
        <div className="text-xs text-muted-foreground">
          {count} {count === 1 ? "template" : "templates"} · {b.priceCents > 0 ? formatKsh(b.priceCents) : "Free"}
        </div>
      </div>
    </Link>
  );
}
