import { cn } from "@pryntkit/ui/lib/utils";
import { hasPermission } from "@pryntkit/auth/permissions";
import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminHeading, FilterForm, kes, Pager } from "@/components/admin/admin-ui";
import { ShareTemplateDialog } from "@/components/admin/share-template-dialog";
import { EditTemplateDialog, type AdminTemplate } from "@/components/admin/edit-template-dialog";
import { NewTemplateDialog } from "@/components/admin/new-template-dialog";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Templates" };

const STATUSES = [
  { value: "PUBLISHED", label: "Published" },
  { value: "DRAFT", label: "Draft" },
  { value: "ARCHIVED", label: "Archived" },
];

export default async function AdminTemplatesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const session = await requireStaff("/admin/templates", { template: ["read"] });
  const sp = await searchParams;
  const params = new URLSearchParams();
  if (sp.q) params.set("q", sp.q.slice(0, 120));
  if (STATUSES.some((s) => s.value === sp.status)) params.set("status", sp.status!);
  if (sp.page && /^\d+$/.test(sp.page)) params.set("page", sp.page);
  const res = await userApi<{
    data: AdminTemplate[];
    categories: { id: string; name: string }[];
    pagination: { page: number; totalPages: number; total: number };
  }>(`/admin/templates?${params.toString()}`);
  const canEdit = hasPermission(session.user.role, { template: ["update"] });
  const canCreate = hasPermission(session.user.role, { template: ["create"] });

  return (
    <div className="grid gap-6">
      <AdminHeading
        title="Templates"
        description={`${res.pagination.total} templates. Design them in the builder, then set price, category and featured position here.`}
      >
        {canCreate && <NewTemplateDialog categories={res.categories} />}
      </AdminHeading>
      <FilterForm action="/admin/templates" q={sp.q} status={sp.status} statuses={STATUSES} placeholder="Search title or slug" />
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Template</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Views</TableHead>
              <TableHead className="text-right">Designs</TableHead>
              <TableHead className="text-right">Purchases</TableHead>
              {canEdit && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {res.data.map((t) => (
              <TableRow key={t.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <div className={cn("flex size-12 shrink-0 items-center justify-center overflow-hidden rounded bg-surface", !t.thumbnailUrl && "p-1")}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG preview */}
                      <img src={t.thumbnailUrl ?? t.previewUrl} alt="" className={t.thumbnailUrl ? "size-full object-cover" : "max-h-full max-w-full object-contain"} />
                    </div>
                    <div className="min-w-0">
                      <Link href={(t.isPrivate ? `/shared/${t.slug}` : `/templates/${t.slug}`) as never} className="font-medium hover:underline">{t.title}</Link>
                      {t.isPrivate && <Badge variant="outline" className="ml-2">private</Badge>}
                      <div className="text-xs text-muted-foreground">
                        {t.sizeLabel}
                        {t.isFeatured && ` · featured #${t.featuredRank ?? "–"}`}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={t.status === "PUBLISHED" ? "success" : t.status === "DRAFT" ? "outline" : "secondary"}>{t.status.toLowerCase()}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{t.access === "FREE" ? "Free" : kes(t.priceCents)}</TableCell>
                <TableCell className="text-right tabular-nums">{t.viewCount}</TableCell>
                <TableCell className="text-right tabular-nums">{t._count.designs}</TableCell>
                <TableCell className="text-right tabular-nums">{t._count.entitlements}</TableCell>
                {canEdit && (
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Link href={`/builder/${t.id}`} className="inline-flex h-8 items-center rounded-md px-3 text-xs font-medium hover:bg-secondary">Open builder</Link>
                      <ShareTemplateDialog templateId={t.id} slug={t.slug} title={t.title} isPrivate={t.isPrivate} />
                      <EditTemplateDialog template={t} categories={res.categories} />
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Pager base="/admin/templates" page={res.pagination.page} totalPages={res.pagination.totalPages} params={{ q: sp.q, status: sp.status }} />
    </div>
  );
}
