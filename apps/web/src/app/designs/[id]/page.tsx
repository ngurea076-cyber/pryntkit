import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Editor, type EditorDesign } from "@/components/editor/editor";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Edit design", robots: { index: false } };

export default async function DesignEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const design = await userApi<EditorDesign>(`/designs/${id}`, { returnTo: `/designs/${id}` });
  // Remount when the server revision changes (after restore / loading a newer version).
  return <Editor key={`${design.id}:${design.revision}`} design={design} />;
}
