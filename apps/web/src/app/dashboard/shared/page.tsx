import type { Metadata } from "next";
import { TemplateGrid } from "@/components/catalog/template-card";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import type { TemplateCard } from "@/lib/catalog";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Shared with me" };

type SharedCard = TemplateCard & { permission: "VIEW" | "USE"; shareExpiresAt: string | null };

/** Private templates the user has been invited to by email. */
export default async function SharedWithMePage() {
  const { data, verificationRequired } = await userApi<{ data: SharedCard[]; verificationRequired: boolean }>("/me/shared-templates", {
    returnTo: "/dashboard/shared",
  });
  return (
    <>
      <PageHeading title="Shared with me" description="Private designs you've been invited to view or use." />
      {verificationRequired ? (
        <EmptyState title="Verify your email first" body="Invitations are linked to your email address. Verify it to see designs shared with you." action={{ href: "/dashboard/settings", label: "Account settings" }} />
      ) : data.length ? (
        <TemplateGrid templates={data} hrefFor={(t) => `/shared/${t.slug}`} />
      ) : (
        <EmptyState title="Nothing shared with you yet" body="When someone invites your email address to a private design, it appears here." action={{ href: "/templates", label: "Browse templates" }} />
      )}
    </>
  );
}
