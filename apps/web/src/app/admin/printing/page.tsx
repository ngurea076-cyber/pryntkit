import { hasPermission } from "@pryntkit/auth/permissions";
import type { Metadata } from "next";
import { AdminHeading } from "@/components/admin/admin-ui";
import { PriceListEditor } from "@/components/admin/price-list-editor";
import { getCategories } from "@/lib/catalog";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";
import type { PrintCatalog } from "@/lib/settings";

export const metadata: Metadata = { title: "Print price list" };

export default async function AdminPrintingPage() {
  const session = await requireStaff("/admin/printing", { printCatalog: ["read"] });
  const [setting, cats] = await Promise.all([
    userApi<{ value: PrintCatalog; isDefault: boolean }>("/admin/settings/print.catalog"),
    // Public list: print staff need category names, not the template-catalogue admin view.
    getCategories(),
  ]);
  return (
    <div className="grid gap-6">
      <AdminHeading
        title="Print price list"
        description={`Products, sizes and prices on the printing page (per item, KSh).${setting.isDefault ? " Showing the starter defaults; save to make them yours." : ""}`}
      />
      <PriceListEditor initial={setting.value} categories={cats.map(({ slug, name }) => ({ slug, name }))} canEdit={hasPermission(session.user.role, { printCatalog: ["manage"] })} />
    </div>
  );
}
