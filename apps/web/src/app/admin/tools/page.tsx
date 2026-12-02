import { hasPermission } from "@pryntkit/auth/permissions";
import type { Metadata } from "next";
import { AdminHeading } from "@/components/admin/admin-ui";
import { ToolsEditor } from "@/components/admin/tools-editor";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";
import type { ToolsSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Tools menu" };

export default async function AdminToolsPage() {
  const session = await requireStaff("/admin/tools", { campaign: ["read"] });
  const setting = await userApi<{ value: ToolsSetting }>("/admin/settings/nav.tools");
  return (
    <div className="grid gap-6">
      <AdminHeading title="Tools menu" description="The Tools menu in the website header. Mark a tool “Coming soon” until it's ready, then give it a link." />
      <ToolsEditor initial={setting.value} canEdit={hasPermission(session.user.role, { campaign: ["manage"] })} />
    </div>
  );
}
