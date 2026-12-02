import { hasPermission } from "@pryntkit/auth/permissions";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminHeading } from "@/components/admin/admin-ui";
import { type AdminBlogPost, BlogEditor } from "@/components/admin/blog-editor";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "New article" };

export default async function NewBlogPostPage() {
  const session = await requireStaff("/admin/blog/new", { campaign: ["read"] });
  const [{ data }] = await Promise.all([
    userApi<{ data: { category: string }[] }>("/admin/blog"),
  ]);
  const categories = [...new Set(data.map((p) => p.category))].sort();
  return (
    <div className="grid gap-6">
      <Link href="/admin/blog" className="text-sm text-muted-foreground hover:text-foreground">
        ← All articles
      </Link>
      <AdminHeading title="New article" />
      <BlogEditor categories={categories} canEdit={hasPermission(session.user.role, { campaign: ["manage"] })} />
    </div>
  );
}
