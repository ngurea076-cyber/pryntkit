import type { Metadata } from "next";
import { CollectionTiles } from "@/components/dashboard/collection-tiles";
import { CollectionForm } from "@/components/dashboard/collection-actions";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import type { CollectionSummary } from "@/lib/dashboard-types";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Collections" };

export default async function CollectionsPage() {
  const { data } = await userApi<{ data: CollectionSummary[] }>("/collections", { returnTo: "/dashboard/collections" });
  return (
    <>
      <PageHeading title="Collections" description="Group templates for events, clients and projects.">
        <CollectionForm mode="create" />
      </PageHeading>
      {data.length ? (
        <CollectionTiles collections={data} />
      ) : (
        <EmptyState
          title="No collections yet"
          body="Create one here, or use “Collection” on any template page."
          action={{ href: "/templates", label: "Browse templates" }}
        />
      )}
    </>
  );
}
