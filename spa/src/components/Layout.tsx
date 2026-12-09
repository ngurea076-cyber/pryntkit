import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Outlet } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { getCategories, type CategorySummary } from "../lib/catalog";
import { getSetting } from "../lib/settings";
import { getBanners, type Banner } from "../lib/banners";
import { getBundles, type Bundle } from "../lib/bundles";
import { HeaderBar, type HeaderTool } from "./layout/header-bar";
import { ScrollToHash } from "./layout/scroll-to-hash";
import { SiteFooter } from "./layout/site-footer";
import { AnnouncementBar } from "./marketing/banners";
import { MobileDashboardNav } from "@/components/dashboard/dashboard-nav";
import { SeoHead } from "@/components/layout/seo-head";

export function Layout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const inWorkspace = pathname.startsWith("/dashboard");
  const showCatalogNav = pathname === "/" || pathname === "/templates" || pathname.startsWith("/bundles");
  const showMarketingChrome = !inWorkspace && !pathname.startsWith("/admin") && !pathname.startsWith("/designs/") && !pathname.startsWith("/builder/") && !pathname.startsWith("/design-studio/") && !pathname.startsWith("/templates/") && !pathname.startsWith("/shared/");
  const showWorkspaceNav = !!user && (inWorkspace || pathname === "/templates" || pathname.startsWith("/templates/"));
  const showEvents = !!user && (user.accountType === "creator" || user.isStaff);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [tools, setTools] = useState<HeaderTool[]>([]);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [announcement, setAnnouncement] = useState<Banner | null>(null);

  useEffect(() => {
    let active = true;
    if (showCatalogNav) {
      void getCategories().then((data) => { if (active) setCategories(data); });
      void getSetting("nav.tools").then((s) => { if (active) setTools(s.tools); });
      void getBundles().then((data) => { if (active) setBundles(data); });
    }
    if (showMarketingChrome) void getBanners("ANNOUNCEMENT_BAR").then((b) => { if (active) setAnnouncement(b[0] ?? null); });
    return () => { active = false; };
  }, [showCatalogNav, showMarketingChrome]);

  const headerUser = user ? { name: user.name, email: user.email, isStaff: user.isStaff } : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SeoHead />
      <HeaderBar
        user={headerUser}
        categories={showCatalogNav ? categories : []}
        tools={showCatalogNav ? tools : []}
        bundles={showCatalogNav ? bundles : []}
        hideWorkspaceActions={inWorkspace}
        announcement={showMarketingChrome && announcement ? <AnnouncementBar banner={announcement} /> : undefined}
      />
      <ScrollToHash />
      <main className={`flex-1 ${inWorkspace ? "pb-24 lg:pb-0" : ""}`}>
        <Outlet />
      </main>
      {inWorkspace && <MobileDashboardNav />}
      {!showWorkspaceNav && !inWorkspace && <SiteFooter />}
    </div>
  );
}
