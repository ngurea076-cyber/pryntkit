"use client";

import { applyFields, type DesignDocument, type FieldValues, isFieldVisible, type TemplateField } from "@pryntkit/design-schema";
import { renderSvg } from "@pryntkit/renderer";
import { Alert, AlertDescription, AlertTitle } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { AlertTriangle, Check, Download, Loader2, Ticket } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FieldInput } from "@/components/editor/field-input";
import type { UploadTarget } from "@/components/editor/image-field";
import { ApiError } from "@/lib/api";

export interface PublicCampaign {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  accessMode: "PUBLIC" | "TICKET_REQUIRED" | "CATEGORY_RESTRICTED" | "ALLOWLIST_RESTRICTED";
  sandbox: boolean;
  open: boolean;
  closedReason: string | null;
  template: { title: string };
  document: DesignDocument;
  fields: (TemplateField & { locked: boolean })[];
  previewFields: TemplateField[];
}

interface Participation {
  id: string;
  status: "DRAFT" | "RENDERING" | "FINALIZED" | "FAILED";
  revision: number;
  values: FieldValues;
  previewValues?: FieldValues;
  renderCount: number;
  revisionsLeft: number;
  error: string | null;
}

const CLOSED: Record<string, string> = {
  CAMPAIGN_EXPIRED: "This campaign has ended.",
  CAMPAIGN_NOT_ACTIVE: "This campaign isn't open right now.",
  CAMPAIGN_NOT_STARTED: "This campaign hasn't started yet.",
  CAPACITY_EXHAUSTED: "This campaign has reached its poster limit.",
};

type Errors = Record<string, string>;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/v1/events/${path}`, {
    ...init,
    credentials: "same-origin",
    headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  const body = (await res.json().catch(() => null)) as (T & { message?: string; code?: string; fieldErrors?: Errors }) | null;
  if (!res.ok) {
    const err = new ApiError(res.status, typeof body?.message === "string" ? body.message : `Request failed (${res.status})`);
    Object.assign(err, { code: body?.code, fieldErrors: body?.fieldErrors });
    throw err;
  }
  return body as T;
}

const safeReturnUrl = (u: string | null) => {
  try {
    return u && ["http:", "https:"].includes(new URL(u).protocol) ? u : null;
  } catch {
    return null;
  }
};

/**
 * Hosted poster editor for event attendees. No account: the browser holds an HttpOnly cookie for
 * this one participation (set by a guest start or a ticket launch link). Every rule — locked
 * fields, eligibility, capacity — is enforced by the API; this UI only reflects it.
 */
export function PosterEditor({ campaign }: { campaign: PublicCampaign }) {
  const [p, setP] = useState<Participation | null>(null);
  const [state, setState] = useState<"loading" | "none" | "ready">("loading");
  const [values, setValues] = useState<FieldValues>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [returnUrl, setReturnUrl] = useState<string | null>(null);
  const revision = useRef(1);
  const saveChain = useRef<Promise<boolean>>(Promise.resolve(true));

  const ticketMode = campaign.accessMode !== "PUBLIC";

  const load = useCallback(async () => {
    try {
      const me = await call<Participation>(`${campaign.slug}/me`);
      setP(me);
      setValues(me.values);
      revision.current = me.revision;
      setState("ready");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setState("none");
      else setMessage({ kind: "error", text: (e as Error).message });
    }
  }, [campaign.slug]);

  useEffect(() => {
    setReturnUrl(safeReturnUrl(sessionStorage.getItem(`pryntkit:return:${campaign.slug}`)));
    void load();
  }, [load, campaign.slug]);

  const save = useCallback(async (): Promise<boolean> => {
    if (!dirty) return true;
    setSaving(true);
    try {
      const saved = await call<Participation>(`${campaign.slug}/me`, { method: "PATCH", body: JSON.stringify({ revision: revision.current, values: editableValues(campaign, values) }) });
      revision.current = saved.revision;
      setP((prev) => (prev ? { ...prev, ...saved, previewValues: { ...prev.previewValues, ...saved.values } } : saved));
      setDirty(false);
      setErrors({});
      return true;
    } catch (e) {
      const fe = (e as { fieldErrors?: Errors }).fieldErrors;
      if (fe) setErrors(fe);
      setMessage({ kind: "error", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  }, [dirty, campaign, values]);

  // Debounced autosave.
  useEffect(() => {
    if (!dirty || state !== "ready") return;
    const t = setTimeout(() => {
      saveChain.current = saveChain.current.then(save);
    }, 900);
    return () => clearTimeout(t);
  }, [dirty, values, save, state]);

  async function start() {
    setBusy(true);
    setMessage(null);
    try {
      await call(`${campaign.slug}/participations`, { method: "POST" });
      await load();
    } catch (e) {
      setMessage({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function finalize() {
    setBusy(true);
    setMessage(null);
    try {
      if (!(await (saveChain.current = saveChain.current.then(save)))) return;
      const done = await call<Participation>(`${campaign.slug}/me/finalize`, { method: "POST" });
      setP((prev) => ({ ...done, previewValues: prev?.previewValues }));
      setMessage({ kind: "info", text: done.renderCount > 1 ? "Your poster was updated." : "Your poster is ready." });
    } catch (e) {
      const fe = (e as { fieldErrors?: Errors }).fieldErrors;
      if (fe) setErrors(fe);
      setMessage({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const previewValues = useMemo(() => ({ ...p?.previewValues, ...values }), [p?.previewValues, values]);
  const svg = useMemo(
    () =>
      renderSvg(applyFields(campaign.document, campaign.previewFields, previewValues), {
        page: 0,
        imageResolver: (src) => (src.startsWith("upload:") ? `/api/v1/events/${campaign.slug}/me/uploads/${src.slice(7)}/content` : src),
      }),
    [campaign, previewValues],
  );

  const uploadTarget: UploadTarget = useMemo(
    () => ({
      uploadUrl: `/api/v1/events/${campaign.slug}/me/uploads`,
      contentUrl: (id, size) => `/api/v1/events/${campaign.slug}/me/uploads/${id}/content${size === "thumb" ? "?size=thumb" : ""}`,
      libraryUrl: null,
    }),
    [campaign.slug],
  );

  const finalized = p?.status === "FINALIZED";
  const canEdit = state === "ready" && (!finalized || (p?.revisionsLeft ?? 0) > 0);
  const visible = campaign.fields.filter((f) => isFieldVisible(f, values));

  return (
    <div className="grid min-h-[calc(100svh-3.5rem)] lg:grid-cols-[420px_1fr]">
      <aside className="grid content-start gap-6 border-b bg-background p-6 lg:h-[calc(100svh-3.5rem)] lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="grid gap-1">
          <p className="text-xs text-muted-foreground">{ticketMode ? "Ticket holders' poster" : "Event poster"}</p>
          <h1 className="text-2xl font-medium">{campaign.name}</h1>
          {campaign.description && <p className="text-sm text-muted-foreground">{campaign.description}</p>}
        </div>

        {campaign.sandbox && (
          <Alert>
            <AlertTitle>Sandbox</AlertTitle>
            <AlertDescription>Test campaign: posters are watermarked and not for use.</AlertDescription>
          </Alert>
        )}

        {state === "loading" && <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />}

        {state === "none" &&
          (ticketMode ? (
            <div className="grid gap-3 rounded-md bg-surface p-4 text-sm">
              <Ticket className="size-5" aria-hidden />
              <p className="font-medium">This poster is for verified ticket holders</p>
              <p className="text-muted-foreground">Open it from your ticket page on the event&apos;s ticketing website. The link there checks your ticket and brings you back here.</p>
            </div>
          ) : campaign.open ? (
            <Button onClick={() => void start()} loading={busy} className="justify-self-start">
              Create my poster
            </Button>
          ) : (
            <p className="rounded-md bg-surface p-4 text-sm">{CLOSED[campaign.closedReason ?? ""] ?? "This campaign isn't open right now."}</p>
          ))}

        {state === "ready" && p && (
          <>
            <fieldset disabled={!canEdit || busy} className="grid gap-6">
              <legend className="sr-only">Your details</legend>
              {visible.map((f) => (
                <FieldInput
                  key={f.key}
                  field={f}
                  value={values[f.key] ?? ""}
                  error={errors[f.key]}
                  locked={f.locked}
                  document={campaign.document}
                  uploadTarget={uploadTarget}
                  onChange={(v) => {
                    setValues((prev) => ({ ...prev, [f.key]: v }));
                    setDirty(true);
                  }}
                />
              ))}
            </fieldset>

            <div className="grid gap-3 border-t pt-4">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
                {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : dirty ? null : <Check className="size-3.5" aria-hidden />}
                {saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
              </p>
              {finalized ? (
                <>
                  <Button asChild>
                    <a href={`/api/v1/events/${campaign.slug}/me/poster`} download>
                      <Download /> Download poster
                    </a>
                  </Button>
                  {p.revisionsLeft > 0 ? (
                    <Button variant="secondary" onClick={() => void finalize()} loading={busy} disabled={!dirty && !saving}>
                      Update poster ({p.revisionsLeft} {p.revisionsLeft === 1 ? "change" : "changes"} left)
                    </Button>
                  ) : (
                    <p className="text-xs text-muted-foreground">This poster can&apos;t be changed any more.</p>
                  )}
                </>
              ) : (
                <Button onClick={() => void finalize()} loading={busy}>
                  {p.status === "FAILED" ? "Try again" : "Create my poster"}
                </Button>
              )}
              {!finalized && <p className="text-xs text-muted-foreground">Check your details first: after creating it you can make {campaign.fields.length ? "a limited number of" : "no"} changes.</p>}
            </div>
          </>
        )}

        {message && (
          <p role={message.kind === "error" ? "alert" : "status"} className={message.kind === "error" ? "flex items-start gap-2 text-sm text-destructive" : "text-sm font-medium text-success"}>
            {message.kind === "error" && <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />}
            {message.text}
          </p>
        )}
        {returnUrl && (
          <a href={returnUrl} className="text-sm underline underline-offset-4">
            Back to your tickets
          </a>
        )}
      </aside>

      <section className="flex min-h-[50vh] items-center justify-center bg-surface p-6 sm:p-10">
        <div
          role="img"
          aria-label="Live preview of your poster"
          className="flex h-full max-h-[calc(100svh-8rem)] w-full items-center justify-center [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full [&>svg]:shadow-2xl"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </section>
    </div>
  );
}

/** Only fields the attendee may change are sent; locked ones are filled by the server. */
function editableValues(campaign: PublicCampaign, values: FieldValues): FieldValues {
  const out: FieldValues = {};
  for (const f of campaign.fields) if (!f.locked && f.key in values) out[f.key] = values[f.key]!;
  return out;
}
