import { Badge } from "@pryntkit/ui/components/primitives";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { ArchiveTemplateButton, NewPosterTemplateForm } from "@/components/organizer/poster-templates";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "My poster templates" };

interface Row {
  id: string;
  title: string;
  sizeLabel: string;
  status: "DRAFT" | "PUBLISHED";
  updatedAt: string;
  publishedVersion: number | null;
  campaigns: number;
  previewSvg: string | null;
}

const dt = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

export default async function PosterTemplatesPage() {
  const returnTo = "/dashboard/poster-templates";
  const [{ data }, sizes] = await Promise.all([
    userApi<{ data: Row[] }>("/organizer/my-templates", { returnTo }),
    userApi<{ data: { key: string; label: string; width: number; height: number; unit: string }[] }>("/organizer/builder/sizes", { returnTo }),
  ]);
  return (
    <>
      <PageHeading
        title="My poster templates"
        description="Design your own event poster from scratch — your branding, your layout. Only you can use these templates, in your own campaigns; they never appear in the marketplace."
      />
      <div className="grid gap-8">
        <NewPosterTemplateForm sizes={sizes.data} />
        {data.length === 0 ? (
          <EmptyState title="No templates yet" body="Create one above, add your event's artwork, text and a photo frame, then mark which fields attendees fill in (their name, photo…). Publish it to use it in a campaign." />
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((t) => (
              <li key={t.id} className="grid content-start gap-3">
                <Link href={`/design-studio/${t.id}`} className="flex aspect-square items-center justify-center rounded-md bg-surface p-4 transition-colors hover:bg-secondary" aria-label={`Edit ${t.title}`}>
                  {t.previewSvg ? (
                    // Our own renderer's output (schema-validated document, escaped text).
                    <div className="flex size-full items-center justify-center [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full [&>svg]:shadow-md" dangerouslySetInnerHTML={{ __html: t.previewSvg }} />
                  ) : (
                    <span className="text-sm text-muted-foreground">No preview</span>
                  )}
                </Link>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {t.sizeLabel} · edited {dt.format(new Date(t.updatedAt))}
                      {t.campaigns > 0 && ` · ${t.campaigns} campaign${t.campaigns === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  <Badge variant={t.publishedVersion ? "success" : "secondary"}>{t.publishedVersion ? `Published v${t.publishedVersion}` : "Draft"}</Badge>
                </div>
                <div className="flex flex-wrap gap-3 text-sm">
                  <Link href={`/design-studio/${t.id}`} className="font-medium underline underline-offset-4">
                    Edit design
                  </Link>
                  {t.publishedVersion && (
                    <Link href="/dashboard/events" className="underline underline-offset-4">
                      Use in a campaign
                    </Link>
                  )}
                  <ArchiveTemplateButton id={t.id} title={t.title} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
