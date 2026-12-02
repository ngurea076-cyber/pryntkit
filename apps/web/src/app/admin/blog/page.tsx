import { hasPermission } from "@pryntkit/auth/permissions";
import { Button } from "@pryntkit/ui/components/button";
import { Badge } from "@pryntkit/ui/components/primitives";
import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminHeading, dateTime } from "@/components/admin/admin-ui";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Blog" };

interface Row {
  id: string;
  slug: string;
  title: string;
  category: string;
  status: "DRAFT" | "PUBLISHED";
  publishedAt: string | null;
  updatedAt: string;
}

export default async function AdminBlogPage() {
  const session = await requireStaff("/admin/blog", { campaign: ["read"] });
  const { data } = await userApi<{ data: Row[] }>("/admin/blog");
  const canEdit = hasPermission(session.user.role, { campaign: ["manage"] });
  return (
    <div className="grid gap-6">
      <AdminHeading title="Blog" description="Articles on /blog and the homepage. Drafts stay private until you publish them.">
        {canEdit && (
          <Button asChild>
            <Link href="/admin/blog/new">
              <Plus /> New article
            </Link>
          </Button>
        )}
      </AdminHeading>
      {data.length === 0 ? (
        <p className="rounded-2xl bg-surface p-8 text-center text-sm text-muted-foreground">No articles yet.</p>
      ) : (
        <ul className="grid gap-2">
          {data.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-medium">
                  {p.title}
                  <Badge variant={p.status === "PUBLISHED" ? "success" : "outline"}>{p.status === "PUBLISHED" ? "published" : "draft"}</Badge>
                </p>
                <p className="text-xs text-muted-foreground">
                  {p.category} · {p.publishedAt ? `published ${dateTime.format(new Date(p.publishedAt))}` : `edited ${dateTime.format(new Date(p.updatedAt))}`}
                </p>
              </div>
              <Button asChild size="sm" variant="secondary">
                <Link href={`/admin/blog/${p.id}` as never}>{canEdit ? "Edit" : "View"}</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
