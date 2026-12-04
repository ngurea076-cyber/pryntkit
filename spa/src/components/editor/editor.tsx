import {
  applyFields,
  defaultValues,
  type DesignDocument,
  type FieldValues,
  isFieldVisible,
  type TemplateField,
  validateValues,
} from "@pryntkit/design-schema";
import { renderSvg, textWarnings } from "@pryntkit/renderer";
import { exportPdf, exportRaster, exportSvg, imageUrl, saveBlob } from "@/lib/export";
import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@pryntkit/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@pryntkit/ui/components/dropdown-menu";
import { cn } from "@pryntkit/ui/lib/utils";
import { AlertTriangle, Check, ChevronDown, Download, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { ApiError, apiFetch } from "@/lib/api";
import { FieldInput } from "./field-input";
import { GUEST_UPLOADS } from "./image-field";
import { pageSections } from "./page-sections";
import { createEditorStore, type SaveStatus } from "./store";

export interface EditorDesign {
  id: string;
  title: string;
  revision: number;
  values: FieldValues;
  template: { slug: string; title: string; access: "free" | "premium"; sizeLabel: string };
  document: DesignDocument;
  fields: TemplateField[];
  access: { canEdit: boolean; canDownload: boolean; reason: string | null; expiresAt: string | null };
}

/** Guest editing (free templates, signed out): the draft lives in this browser until sign-in. */
export interface GuestMode {
  /** localStorage key for the draft. */
  storageKey: string;
  signInHref: string;
  signUpHref: string;
  downloadWithoutAccount?: boolean;
}

export interface GuestDraft {
  values: FieldValues;
  title: string;
}

const AUTOSAVE_MS = 1200;

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "All changes saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  error: "Couldn't save",
  conflict: "Changed elsewhere",
  invalid: "Fix highlighted fields",
};

export function Editor({ design, guest }: { design: EditorDesign; guest?: GuestMode }) {
  const [exporting, setExporting] = useState(false);
  const [store] = useState(() => createEditorStore({ values: design.values, title: design.title, revision: design.revision }));
  const state = useStore(store);
  const { values, page, status } = state;
  const readOnly = !design.access.canEdit;
  const [resetOpen, setResetOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  // Multi-page templates: which page's field section is expanded (follows the page being previewed).
  const [openSection, setOpenSection] = useState<number | null>(() => pageSections(design.document, design.fields)[0]?.page ?? null);
  const inFlight = useRef<Promise<boolean> | null>(null);

  // Live preview: the same renderer the server uses for downloads.
  const resolved = useMemo(() => applyFields(design.document, design.fields, values), [design, values]);
  // Inline SVG so the preview uses the same bundled fonts (Inter, Lora) as the downloads.
  // Safe: the document is schema-validated and the renderer escapes every value.
  const previewSvg = useMemo(
    () =>
      renderSvg(resolved, {
        page,
        // Account photos load through the owner-only uploads endpoint; guest photos are inline and memory-only.
        imageResolver: imageUrl,
      }),
    [resolved, page],
  );

  const clientErrors = useMemo(() => validateValues(design.fields, values).errors, [design.fields, values]);
  const warningsByField = useMemo(() => {
    const flagged = new Map(textWarnings(resolved).map((w) => [w.elementId, w.kind]));
    const out: Record<string, string> = {};
    for (const f of design.fields) {
      for (const t of f.targets) {
        const kind = flagged.get(t.elementId);
        if (kind && t.property === "text") {
          out[f.key] = kind === "too_wide" ? "This may be too long to fit — check the preview." : "Too many lines may overflow — check the preview.";
        }
      }
    }
    return out;
  }, [resolved, design.fields]);

  const save = useCallback(async (): Promise<boolean> => {
    if (readOnly) return false;
    const s = store.getState();
    if (guest) {
      const savedValues = { ...s.values };
      for (const field of design.fields) {
        if (field.type !== "image" || !savedValues[field.key]) continue;
        try {
          const imageValue = JSON.parse(savedValues[field.key]!) as { dataUrl?: unknown };
          if (typeof imageValue.dataUrl === "string") savedValues[field.key] = "";
        } catch {
          // Leave invalid values for normal validation and repair.
        }
      }
      const draft: GuestDraft = { values: savedValues, title: s.title.trim() || design.template.title };
      try {
        localStorage.setItem(guest.storageKey, JSON.stringify(draft));
      } catch {
        // Storage full or blocked: the edits are still on screen and are sent on sign-in.
      }
      s.markSaved(s.revision, s.values, s.title);
      return true;
    }
    if (s.status === "conflict") return false;
    if (Object.keys(validateValues(design.fields, s.values).errors).length) {
      s.markFailed("invalid", "Fix the highlighted fields to save.");
      return false;
    }
    const snapshot = { values: s.values, title: s.title.trim() || design.template.title };
    s.markSaving();
    try {
      const res = await apiFetch<{ revision: number }>(`/designs/${design.id}`, {
        method: "PATCH",
        body: JSON.stringify({ revision: s.revision, values: snapshot.values, title: snapshot.title }),
      });
      store.getState().markSaved(res.revision, snapshot.values, snapshot.title);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) store.getState().markFailed("conflict", e.message);
      else if (e instanceof ApiError && e.status === 422) store.getState().markFailed("invalid", e.message);
      else store.getState().markFailed("error", e instanceof Error ? e.message : "Couldn't save");
      return false;
    }
  }, [store, design, readOnly, guest]);

  const flush = useCallback(async () => {
    if (inFlight.current) await inFlight.current;
    if (store.getState().status === "unsaved") {
      inFlight.current = save();
      const ok = await inFlight.current;
      inFlight.current = null;
      return ok;
    }
    return store.getState().status === "saved";
  }, [save, store]);

  // Debounced autosave.
  useEffect(() => {
    if (status !== "unsaved" || readOnly) return;
    const timer = setTimeout(() => void flush(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [values, state.title, status, flush, readOnly]);

  // Warn before leaving with unsaved work.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      const st = store.getState().status;
      if (st === "unsaved" || st === "saving") e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [store]);

  // Undo / redo shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || readOnly) return;
      e.preventDefault();
      if (e.shiftKey) store.getState().redo();
      else store.getState().undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store, readOnly]);

  const isPrint = design.document.physical.unit === "mm";
  const downloads: { label: string; hint: string; query: string }[] = isPrint
    ? [
        { label: "PDF — print ready", hint: "Vector, exact size, fonts embedded. Best for printing.", query: "format=pdf" },
        { label: `PDF — with bleed & crop marks`, hint: `Adds ${design.document.bleed} mm bleed and trim marks for print shops.`, query: "format=pdf&bleed=1&cropMarks=1" },
        { label: "PNG — very high resolution", hint: "Up to 600 DPI for print; keeps the exact design size.", query: `format=png&dpi=600&page=${page + 1}` },
        { label: "JPG — very high resolution", hint: "Up to 600 DPI, high-quality image for print and sharing.", query: `format=jpg&dpi=600&page=${page + 1}` },
        { label: "SVG — vector", hint: "For designers and sign makers.", query: `format=svg&page=${page + 1}` },
      ]
    : [
        { label: "PNG", hint: "Full quality, best for social media.", query: `format=png&page=${page + 1}` },
        { label: "JPG", hint: "Smaller file size.", query: `format=jpg&page=${page + 1}` },
        { label: "SVG — vector", hint: "For designers.", query: `format=svg&page=${page + 1}` },
      ];

  async function download(query: string) {
    if (!(await flush())) return;
    if (guest && !guest.downloadWithoutAccount) {
      setSignInOpen(true);
      return;
    }
    // Generated in the browser (lib/export.ts) from the same renderer as the preview.
    const q = new URLSearchParams(query);
    const format = q.get("format") ?? "png";
    const pageIndex = Math.max(0, Number(q.get("page") ?? "1") - 1);
    const base = (design.title || design.template.slug).replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "design";
    setExporting(true);
    try {
      if (format === "pdf") {
        const bleed = q.get("bleed") === "1";
        saveBlob(await exportPdf(resolved, { bleed, cropMarks: q.get("cropMarks") === "1", title: design.title }), `${base}${bleed ? "-print" : ""}.pdf`);
      } else if (format === "svg") {
        saveBlob(await exportSvg(resolved, pageIndex), `${base}.svg`);
      } else {
        const dpi = q.get("dpi") ? Number(q.get("dpi")) : undefined;
        const blob = await exportRaster(resolved, { page: pageIndex, dpi, format: format === "jpg" ? "jpg" : "png" });
        saveBlob(blob, `${base}${resolved.pages.length > 1 ? `-page-${pageIndex + 1}` : ""}.${format === "jpg" ? "jpg" : "png"}`);
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : "Download failed");
    } finally {
      setExporting(false);
    }
  }


  const visibleFields = design.fields.filter((f) => isFieldVisible(f, values));
  // Other text already on the design helps the AI keep suggestions consistent (names, dates…).
  const aiOtherFields = Object.fromEntries(
    design.fields
      .filter((f) => (f.type === "text" || f.type === "multiline") && values[f.key]?.trim())
      .slice(0, 12)
      .map((f) => [f.label.slice(0, 80), values[f.key]!.slice(0, 300)]),
  );
  const errors = { ...clientErrors, ...Object.fromEntries(Object.entries(state.serverErrors).filter(([, v]) => v)) };
  const sections = pageSections(design.document, visibleFields);
  const renderField = (field: (typeof visibleFields)[number]) => (
    <FieldInput
      key={field.key}
      field={field}
      value={values[field.key] ?? ""}
      error={errors[field.key]}
      warning={warningsByField[field.key]}
      onChange={(v) => state.setValue(field.key, v)}
      document={design.document}
      uploadTarget={guest ? GUEST_UPLOADS : undefined}
      signInHref={guest?.signInHref}
      ai={readOnly ? undefined : { templateTitle: design.template.title, otherFields: aiOtherFields }}
    />
  );

  return (
    <div className="grid min-h-[calc(100svh-72px)] lg:min-h-[calc(100svh-5rem)] lg:grid-cols-[400px_1fr]">
      {/* Fields panel */}
      <aside className="grid content-start gap-6 border-b bg-background p-6 lg:h-[calc(100svh-5rem)] lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="grid gap-1">
          <div className="flex items-center justify-between gap-2">
            <Link to={`/templates/${design.template.slug}`} className="truncate text-xs text-muted-foreground hover:text-foreground">
              {design.template.title} · {design.template.sizeLabel}
            </Link>
            <SaveIndicator guest={!!guest} status={status} message={state.message} onRetry={() => void flush()} onReload={() => window.location.reload()} />
          </div>
          <input
            aria-label="Design name"
            value={state.title}
            maxLength={80}
            disabled={readOnly}
            onChange={(e) => state.setTitle(e.target.value)}
            className="-mx-2 rounded-md px-2 py-1 text-xl font-medium outline-none hover:bg-secondary focus:bg-secondary"
          />
        </div>

        {guest ? (
          <p className="rounded-md bg-surface p-3 text-sm">
              Free template. Guest photos stay only in this editing session and are not saved to drafts. Download before refreshing or leaving. {guest.downloadWithoutAccount ? "Download without an account." : <> <a href={guest.signInHref} className="font-medium underline underline-offset-4">Sign in</a> to download; your other changes come with you.</>}
          </p>
        ) : readOnly ? (
          <div className="grid gap-2 rounded-md bg-surface p-3 text-sm">
            <p>
              {design.access.reason === "ACCESS_EXPIRED"
                ? "Your 7-day access has ended, so editing and downloads are locked. Your saved design stays here."
                : design.access.reason === "SHARE_ENDED"
                  ? "Your invitation to this private design has ended, so editing and downloads are locked. Ask the sender to invite you again."
                  : "This premium template needs to be purchased before you can edit it."}
            </p>
            {design.access.reason !== "SHARE_ENDED" && (
              <Link to={`/templates/${design.template.slug}`} className="font-medium underline underline-offset-4">
                {design.access.reason === "ACCESS_EXPIRED" ? "Renew access" : "Buy access"}
              </Link>
            )}
          </div>
        ) : design.access.expiresAt ? (
          <p className="text-xs text-muted-foreground">
            Premium access until{" "}
            {new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(new Date(design.access.expiresAt))}
          </p>
        ) : null}

        <fieldset disabled={readOnly} className="grid gap-6">
          <legend className="sr-only">Editable fields</legend>
          {sections.length <= 1
            ? visibleFields.map(renderField)
            : // One collapsible section per page keeps long multi-page forms short; opening a section shows that page.
              sections.map((s) => {
                const open = openSection === s.page;
                const issues = s.fields.filter((f) => errors[f.key]).length;
                return (
                  <div key={s.page} className="grid gap-4 border-b pb-4 last:border-b-0">
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={`page-fields-${s.page}`}
                      onClick={() => {
                        setOpenSection(open ? null : s.page);
                        if (!open) state.setPage(s.page);
                      }}
                      className="flex items-center justify-between gap-2 text-left"
                    >
                      <span className="font-medium">{s.name}</span>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        {issues > 0 && <span className="rounded-sm bg-destructive/10 px-1.5 py-0.5 text-destructive">{issues} to fix</span>}
                        {s.fields.length} {s.fields.length === 1 ? "field" : "fields"}
                        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
                      </span>
                    </button>
                    {open && (
                      <div id={`page-fields-${s.page}`} className="grid gap-6">
                        {s.fields.map(renderField)}
                      </div>
                    )}
                  </div>
                );
              })}
        </fieldset>

        {/* Kept at the bottom, away from the fields and Download, and confirmed before anything changes. */}
        {!readOnly && design.fields.length > 0 && (
          <div className="border-t pt-4">
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              Reset to template defaults
            </button>
          </div>
        )}
      </aside>

      {/* Preview + toolbar */}
      <section className="flex min-w-0 flex-col bg-surface lg:h-[calc(100svh-5rem)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-background px-4 py-2">
          <p className="text-xs text-muted-foreground">
            Preview{design.document.pages.length > 1 ? ` · page ${page + 1} of ${design.document.pages.length}` : ""}
          </p>
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" disabled={exporting || !design.access.canDownload || Object.keys(clientErrors).length > 0}>
 {exporting ? "Preparing…" : "Download"} <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                {downloads.map((d, i) => (
                  <div key={d.query}>
                    {i === 2 && <DropdownMenuSeparator />}
                    <DropdownMenuItem onSelect={() => void download(d.query)}>
                      <div>
                        <div className="font-medium">{d.label}</div>
                        <div className="text-xs text-muted-foreground">{d.hint}</div>
                      </div>
                    </DropdownMenuItem>
                  </div>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex min-h-[50vh] flex-1 items-center justify-center p-6 sm:p-10">
          <div
            role="img"
            aria-label="Live preview of your design"
            className="flex h-full max-h-[calc(100svh-12rem)] w-full items-center justify-center [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full [&>svg]:shadow-2xl"
            dangerouslySetInnerHTML={{ __html: previewSvg }}
          />
        </div>

        {design.document.pages.length > 1 && (
          <nav aria-label="Pages" className="flex justify-center gap-2 border-t bg-background p-2">
            {design.document.pages.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  state.setPage(i);
                  setOpenSection(i);
                }}
                aria-current={i === page ? "page" : undefined}
                className={cn("h-8 min-w-8 rounded-md px-2 text-sm", i === page ? "bg-ink text-ink-foreground" : "bg-secondary")}
              >
                {p.name ?? i + 1}
              </button>
            ))}
          </nav>
        )}
      </section>

      {guest && !guest.downloadWithoutAccount && (
        <Dialog open={signInOpen} onOpenChange={setSignInOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Sign in to download</DialogTitle>
              <DialogDescription>
                This template is free. Sign in or create a free account to download it. Your changes are saved to your account
                when you do.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button asChild variant="secondary">
                <a href={guest.signUpHref}>Create account</a>
              </Button>
              <Button asChild>
                <a href={guest.signInHref}>Sign in</a>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset to template defaults?</DialogTitle>
            <DialogDescription>
              Every field goes back to the template&apos;s original text, colours and images. Press Ctrl+Z straight away if you change your mind.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Keep my changes</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                state.resetValues(defaultValues(design.fields));
                setResetOpen(false);
              }}
            >
              Reset all fields
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SaveIndicator({
  guest,
  status,
  message,
  onRetry,
  onReload,
}: {
  guest?: boolean;
  status: SaveStatus;
  message: string | null;
  onRetry: () => void;
  onReload: () => void;
}) {
  return (
    <div
      className={cn("flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground", status === "saved" && "font-medium text-success")}
      aria-live="polite"
    >
      {status === "saving" && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      {status === "saved" && <Check className="size-3.5" aria-hidden />}
      {(status === "error" || status === "conflict" || status === "invalid") && (
        <AlertTriangle className="size-3.5 text-destructive" aria-hidden />
      )}
      <span title={message ?? undefined} className={cn(status === "error" || status === "conflict" ? "text-destructive" : undefined)}>
        {guest && status === "saved" ? "Saved on this device" : STATUS_TEXT[status]}
      </span>
      {status === "error" && (
        <button type="button" className="underline" onClick={onRetry}>
          Retry
        </button>
      )}
      {status === "conflict" && (
        <button type="button" className="underline" onClick={onReload}>
          Load latest
        </button>
      )}
    </div>
  );
}
