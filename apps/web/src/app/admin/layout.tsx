import { hasPermission, type PermissionRequest } from "@pryntkit/auth/permissions";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { requireStaff } from "@/lib/session";

const MODULES: { href: string; label: string; group?: string; permission?: PermissionRequest }[] = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/reports", label: "Reports", permission: { analytics: ["read"] } },
  { href: "/admin/templates", label: "Templates & builder", group: "Catalog", permission: { template: ["read"] } },
  { href: "/admin/bundles", label: "Bundles", group: "Catalog", permission: { bundle: ["read"] } },
  { href: "/admin/categories", label: "Categories", group: "Catalog", permission: { template: ["read"] } },
  { href: "/admin/printing", label: "Print price list", group: "Catalog", permission: { printCatalog: ["read"] } },
  { href: "/admin/blog", label: "Blog", group: "Website content", permission: { campaign: ["read"] } },
  { href: "/admin/homepage", label: "Homepage images", group: "Website content", permission: { campaign: ["read"] } },
  { href: "/admin/tools", label: "Tools menu", group: "Website content", permission: { campaign: ["read"] } },
  { href: "/admin/orders", label: "Orders & payments", group: "Sales & marketing", permission: { order: ["read"] } },
  { href: "/admin/promotions", label: "Promotions & offers", group: "Sales & marketing", permission: { campaign: ["read"] } },
  { href: "/admin/banners", label: "Website banners", group: "Sales & marketing", permission: { campaign: ["read"] } },
  { href: "/admin/integrations", label: "Integrations & API", group: "Platform", permission: { integration: ["read"] } },
  { href: "/admin/users", label: "Users & roles", group: "Platform", permission: { customer: ["read"] } },
  { href: "/admin/messages", label: "Contact messages", group: "Support", permission: { support: ["read"] } },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await requireStaff("/admin");
  const items = MODULES.filter((m) => !m.permission || hasPermission(session.user.role, m.permission));

  return (
    <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-8 sm:px-8 lg:grid-cols-[220px_1fr]">
      <aside>
        <AdminNav items={items.map(({ href, label, group }) => ({ href, label, group }))} />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
