import { hasPermission } from "@pryntkit/auth/permissions";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminHeading } from "@/components/admin/admin-ui";
import { type AdminBlogPost, BlogEditor } from "@/components/admin/blog-editor";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Edit article" };

export default async function EditBlogPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const session = await requireStaff(`/admin/blog/${id}`, { campaign: ["read"] });
  const [{ data }, post] = await Promise.all([
    userApi<{ data: { category: string }[] }>("/admin/blog"),
    userApi<AdminBlogPost>(`/admin/blog/${id}`),
  ]);
  const categories = [...new Set(data.map((p) => p.category))].sort();
  return (
    <div className="grid gap-6">
      <Link href="/admin/blog" className="text-sm text-muted-foreground hover:text-foreground">
        ← All articles
      </Link>
      <AdminHeading title="Edit article" />
      <BlogEditor key={post.id} post={post} categories={categories} canEdit={hasPermission(session.user.role, { campaign: ["manage"] })} />
    </div>
  );
}
