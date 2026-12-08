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

export function Layout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const inWorkspace = pathname.startsWith("/dashboard");
  const showWorkspaceNav = !!user && (inWorkspace || pathname === "/templates" || pathname.startsWith("/templates/"));
  const showEvents = !!user && (user.accountType === "creator" || user.isStaff);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [tools, setTools] = useState<HeaderTool[]>([]);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [announcement, setAnnouncement] = useState<Banner | null>(null);

  useEffect(() => {
    getCategories().then(setCategories);
    getSetting("nav.tools").then((s) => setTools(s.tools));
    getBundles().then(setBundles).catch(() => setBundles([]));
    getBanners("ANNOUNCEMENT_BAR").then((b) => setAnnouncement(b[0] ?? null));
  }, []);

  const headerUser = user ? { name: user.name, email: user.email, isStaff: user.isStaff } : null;

  return (
    <>
      <HeaderBar
        user={headerUser}
        categories={categories}
        tools={tools}
        bundles={bundles}
        hideWorkspaceActions={inWorkspace}
        announcement={!inWorkspace && announcement ? <AnnouncementBar banner={announcement} /> : undefined}
      />
      <ScrollToHash />
      <main className={inWorkspace ? "pb-24 lg:pb-0" : undefined}>
        <Outlet />
      </main>
      {inWorkspace && <MobileDashboardNav />}
      {!showWorkspaceNav && !inWorkspace && <SiteFooter />}
    </>
  );
}
