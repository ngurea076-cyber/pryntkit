import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TemplateCard } from "@/components/catalog/template-card";
import { CollectionForm, DeleteCollection, RemoveFromCollection } from "@/components/dashboard/collection-actions";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import type { CollectionDetail } from "@/lib/dashboard-types";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Collection" };

export default async function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Non-UUID ids would fail API validation; treat them as not found.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await userApi<CollectionDetail>(`/collections/${id}`, { returnTo: `/dashboard/collections/${id}` });

  return (
    <>
      <Link href="/dashboard/collections" className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground">
        ← All collections
      </Link>
      <PageHeading title={c.name} description={c.description ?? `${c.templates.length} templates`}>
        <div className="flex gap-2">
          <CollectionForm mode="edit" collection={{ id: c.id, name: c.name, description: c.description }} />
          <DeleteCollection id={c.id} name={c.name} />
        </div>
      </PageHeading>
      {c.templates.length ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
          {c.templates.map((t) => (
            <div key={t.id} className="grid gap-2">
              <TemplateCard template={t} />
              <RemoveFromCollection collectionId={c.id} templateId={t.id} />
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="This collection is empty"
          body="Open any template and choose “Collection” to add it here."
          action={{ href: "/templates", label: "Browse templates" }}
        />
      )}
    </>
  );
}
