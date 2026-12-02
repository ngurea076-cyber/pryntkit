import { hasPermission } from "@pryntkit/auth/permissions";
import type { Metadata } from "next";
import { AdminHeading } from "@/components/admin/admin-ui";
import { type AdminCategory, CategoriesManager } from "@/components/admin/categories-manager";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Categories" };

export default async function AdminCategoriesPage() {
  const session = await requireStaff("/admin/categories", { template: ["read"] });
  const { data } = await userApi<{ data: AdminCategory[] }>("/admin/categories");
  return (
    <div className="grid gap-6">
      <AdminHeading title="Template categories" description="Shown in the Templates menu, filters and homepage. Hide a category to take it off the website without deleting it." />
      <CategoriesManager categories={data} canEdit={hasPermission(session.user.role, { category: ["manage"] })} />
    </div>
  );
}
