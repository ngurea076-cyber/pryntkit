import { hasPermission } from "@pryntkit/auth/permissions";
import type { Metadata } from "next";
import { AdminHeading } from "@/components/admin/admin-ui";
import { HeroEditor } from "@/components/admin/hero-editor";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";
import type { HeroSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Homepage images" };

export default async function AdminHomepagePage() {
  const session = await requireStaff("/admin/homepage", { campaign: ["read"] });
  const setting = await userApi<{ value: HeroSetting }>("/admin/settings/home.hero");
  return (
    <div className="grid gap-6">
      <AdminHeading title="Homepage images" description="Images on the three floating cards in the homepage hero. Empty slots show a placeholder." />
      <HeroEditor initial={setting.value} canEdit={hasPermission(session.user.role, { campaign: ["manage"] })} />
    </div>
  );
}
