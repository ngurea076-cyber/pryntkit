import { hasPermission } from "@pryntkit/auth/permissions";
import { Badge } from "@pryntkit/ui/components/primitives";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminHeading, kes } from "@/components/admin/admin-ui";
import { BundleForm, type AdminBundle } from "@/components/admin/bundle-form";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Bundles" };

export default async function AdminBundlesPage() {
  const session = await requireStaff("/admin/bundles", { bundle: ["read"] });
  const [bundles, templates] = await Promise.all([
    userApi<{ data: AdminBundle[] }>("/admin/bundles"),
    userApi<{ data: { id: string; title: string; access: string; priceCents: number; status: string }[] }>("/admin/templates?status=PUBLISHED&page=1").catch(() => ({ data: [] })),
  ]);
  const canManage = hasPermission(session.user.role, { bundle: ["manage"] });
  // Published templates for the picker (first 25 most recently updated; enough for the sample catalog).
  const options = templates.data.map((t) => ({ id: t.id, title: t.title, priceCents: t.access === "FREE" ? 0 : t.priceCents }));

  return (
    <div className="grid gap-6">
      <AdminHeading title="Bundles" description="Group templates into packs sold at one price.">
        {canManage && <BundleForm templates={options} />}
      </AdminHeading>
      {bundles.data.length === 0 ? (
        <p className="rounded-md bg-surface py-12 text-center text-sm text-muted-foreground">No bundles yet.</p>
      ) : (
        <ul className="divide-y border-y">
          {bundles.data.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Link href={`/bundles/${b.slug}`} className="font-medium hover:underline">{b.title}</Link>
                  <Badge variant={b.status === "PUBLISHED" ? "success" : "outline"}>{b.status.toLowerCase()}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {b.templates.length} templates · {b.accessDays}-day access · {kes(b.priceCents)}
                  {b.savingsCents > 0 && ` (saves ${kes(b.savingsCents)})`}
                </p>
              </div>
              {canManage && <BundleForm templates={options} bundle={b} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
