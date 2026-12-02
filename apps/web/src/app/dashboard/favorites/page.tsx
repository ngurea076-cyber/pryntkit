import type { Metadata } from "next";
import { TemplateGrid } from "@/components/catalog/template-card";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import type { TemplateCard } from "@/lib/catalog";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Favorites" };

export default async function FavoritesPage() {
  const { data } = await userApi<{ data: TemplateCard[] }>("/me/favorites", { returnTo: "/dashboard/favorites" });
  return (
    <>
      <PageHeading title="Favorites" description={`${data.length} saved ${data.length === 1 ? "template" : "templates"}`} />
      {data.length ? (
        <TemplateGrid templates={data} favoriteIds={new Set(data.map((t) => t.id))} />
      ) : (
        <EmptyState
          title="No favorites yet"
          body="Tap the heart on any template to save it here."
          action={{ href: "/templates", label: "Browse templates" }}
        />
      )}
    </>
  );
}
