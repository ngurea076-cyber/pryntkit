import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { TemplateCard } from "@/components/catalog/template-card";
import { CollectionForm, DeleteCollection, RemoveFromCollection } from "@/components/dashboard/collection-actions";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { getCollection, type CollectionDetail as Detail } from "@/lib/dashboard";

const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export function CollectionDetail() {
  const { id } = useParams();
  const [c, setC] = useState<Detail | null | false>(null);

  const load = useCallback(() => {
    if (!id || !isUuid(id)) {
      setC(false);
      return;
    }
    getCollection(id).then(setC).catch(() => setC(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (c === null) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (c === false)
    return (
      <div className="text-sm text-muted-foreground">
        Collection not found. <Link to="/dashboard/collections" className="text-primary-text">All collections</Link>
      </div>
    );

  return (
    <>
      <Link to="/dashboard/collections" className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground">
        ← All collections
      </Link>
      <PageHeading title={c.name} description={c.description ?? `${c.templates.length} templates`}>
        <div className="flex gap-2">
          <CollectionForm mode="edit" collection={{ id: c.id, name: c.name, description: c.description }} onSaved={load} />
          <DeleteCollection id={c.id} name={c.name} />
        </div>
      </PageHeading>
      {c.templates.length ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
          {c.templates.map((t) => (
            <div key={t.id} className="grid gap-2">
              <TemplateCard template={t} shareable={false} />
              <RemoveFromCollection collectionId={c.id} templateId={t.id} onRemoved={load} />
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
