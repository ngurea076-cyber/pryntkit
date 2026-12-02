import { Badge } from "@pryntkit/ui/components/primitives";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Purchases" };

interface AccessRow {
  templateId: string;
  template: { slug: string; title: string; previewUrl: string; sizeLabel: string };
  expiresAt: string;
  active: boolean;
  source: "PURCHASE" | "BUNDLE" | "ADMIN_GRANT";
}

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

export default async function PurchasesPage() {
  const { data } = await userApi<{ data: AccessRow[] }>("/me/entitlements", { returnTo: "/dashboard/purchases" });
  const active = data.filter((r) => r.active);
  const expired = data.filter((r) => !r.active);

  const list = (rows: AccessRow[]) => (
    <ul className="divide-y border-y">
      {rows.map((r) => (
        <li key={r.templateId} className="flex items-center gap-4 py-4">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-md bg-surface p-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- static SVG preview */}
            <img src={r.template.previewUrl} alt="" className="max-h-full max-w-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <Link href={`/templates/${r.template.slug}`} className="block truncate font-medium hover:underline">
              {r.template.title}
            </Link>
            <p className="text-xs text-muted-foreground">
              {r.active ? "Access until" : "Access ended"} {dateFormat.format(new Date(r.expiresAt))}
              {r.source === "BUNDLE" && " · from a bundle"}
            </p>
          </div>
          {r.active ? <Badge variant="success">Active</Badge> : (
            <Link href={`/templates/${r.template.slug}`} className="text-sm underline underline-offset-4">
              Renew
            </Link>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <PageHeading title="Purchases" description="Premium templates you can edit and download." />
      {data.length === 0 ? (
        <EmptyState title="No purchases yet" body="Premium templates you buy appear here with their access dates." action={{ href: "/templates?access=premium", label: "Browse premium templates" }} />
      ) : (
        <div className="grid gap-10">
          {active.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-lg font-medium">Active access</h2>
              {list(active)}
            </section>
          )}
          {expired.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-lg font-medium">Expired</h2>
              <p className="text-sm text-muted-foreground">Your saved designs are kept. Renew to edit and download again.</p>
              {list(expired)}
            </section>
          )}
        </div>
      )}
    </>
  );
}
