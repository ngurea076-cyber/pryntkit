import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { type BuilderData, TemplateBuilder } from "@/components/builder/template-builder";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Template builder", robots: { index: false } };

export default async function BuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireStaff(`/builder/${id}`, { template: ["update"] });
  const data = await userApi<BuilderData>(`/admin/templates/${id}/builder`);
  return <TemplateBuilder data={data} />;
}
