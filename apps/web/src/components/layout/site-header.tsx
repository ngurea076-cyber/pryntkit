import { isStaff } from "@pryntkit/auth/permissions";
import { getCategories, type CategorySummary } from "@/lib/catalog";
import { getSession } from "@/lib/session";
import { AnnouncementBar } from "@/components/marketing/banners";
import { getBanners } from "@/lib/banners";
import { getSetting } from "@/lib/settings";
import { HeaderBar } from "./header-bar";

export async function SiteHeader() {
  const [session, categories, announcements, toolsSetting] = await Promise.all([
    getSession(),
    // The header must render even if the catalog API is briefly unavailable.
    getCategories().catch((): CategorySummary[] => []),
    getBanners("ANNOUNCEMENT_BAR"),
    getSetting("nav.tools"),
  ]);

  return (
    <HeaderBar
      announcement={announcements[0] ? <AnnouncementBar banner={announcements[0]} /> : undefined}
      user={session ? { name: session.user.name, email: session.user.email, isStaff: isStaff(session.user.role) } : null}
      categories={categories.filter((c) => c.templateCount > 0)}
      tools={toolsSetting.tools}
    />
  );
}
