import type { DesignDocument, TemplateField } from "@pryntkit/design-schema";
import { defaultValues } from "@pryntkit/design-schema";
import { Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Editor, type EditorDesign, type GuestDraft } from "./editor";

export interface GuestTemplate {
  template: { id: string; slug: string; title: string; access: "free"; sizeLabel: string; allowGuestDownload: boolean; availableFormats?: string[]; availableSizes?: { label: string; width: number; height: number; unit: "mm" | "px" }[] };
  document: DesignDocument;
  fields: TemplateField[];
}

export const guestDraftKey = (templateId: string) => `pryntkit:guest-draft:${templateId}`;

function readDraft(templateId: string): GuestDraft | null {
  try {
    const raw = sessionStorage.getItem(guestDraftKey(templateId));
    const draft = raw ? (JSON.parse(raw) as GuestDraft) : null;
    return draft && typeof draft.values === "object" && typeof draft.title === "string" ? draft : null;
  } catch {
    return null;
  }
}

/** Signed-out editing of a free template. Explicitly saved text is held only for this browser tab session. */
export function GuestEditor({ data }: { data: GuestTemplate }) {
  const { template } = data;
  // The draft is only readable in the browser, so render after mount (avoids a hydration mismatch).
  const [draft, setDraft] = useState<GuestDraft | null | undefined>(undefined);
  useEffect(() => setDraft(readDraft(template.id)), [template.id]);

  if (draft === undefined) return <Loading />;

  const next = encodeURIComponent(`/templates/${template.slug}/edit`);
  const design: EditorDesign = {
    id: "guest",
    title: draft?.title ?? template.title,
    revision: 1,
    values: { ...defaultValues(data.fields), ...draft?.values },
    template,
    document: data.document,
    fields: data.fields,
    // Keep the action enabled so the editor can either export for a guest or open sign-in.
    access: { canEdit: true, canDownload: true, reason: null, expiresAt: null },
  };
  return (
    <Editor
      design={design}
      guest={{ storageKey: guestDraftKey(template.id), signInHref: `/sign-in?next=${next}`, signUpHref: `/sign-up?next=${next}`, downloadWithoutAccount: template.allowGuestDownload }}
    />
  );
}

/** Signed in: save the guest draft (if any) as a design in the account, then open the full editor. */
export function ClaimGuestDraft({ templateId, slug, fields }: { templateId: string; slug: string; fields: TemplateField[] }) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const draft = readDraft(templateId);
    const values = { ...draft?.values };
    for (const field of fields) {
      if (field.type !== "image" || !values[field.key]) continue;
      try {
        const parsed = JSON.parse(values[field.key]!) as { upload?: unknown; dataUrl?: unknown };
        if (typeof parsed.upload === "string" || typeof parsed.dataUrl === "string") values[field.key] = "";
      } catch {
        // Invalid image values are ignored when the design is created.
      }
    }
    apiFetch<{ id: string }>("/designs", {
      method: "POST",
      body: JSON.stringify(draft ? { templateId, values, title: draft.title } : { templateId }),
    })
      .then(({ id }) => {
        try {
          sessionStorage.removeItem(guestDraftKey(templateId));
        } catch {}
        navigate(`/designs/${id}`, { replace: true });
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong"));
  }, [templateId, slug, fields, navigate]);

  if (error) {
    return (
      <div className="mx-auto grid max-w-md gap-3 p-10 text-center">
        <p className="text-destructive">{error}</p>
        <a href={`/templates/${slug}`} className="text-sm underline underline-offset-4">
          Back to the template
        </a>
      </div>
    );
  }
  return <Loading label="Saving your design to your account…" />;
}

function Loading({ label = "Loading editor…" }: { label?: string }) {
  return (
    <div className="flex min-h-[calc(100svh-72px)] lg:min-h-[calc(100svh-5rem)] items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}
