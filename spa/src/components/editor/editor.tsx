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
import { exportDocx, exportPdf, exportRaster, imageUrl, saveBlob } from "@/lib/export";
import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@pryntkit/ui/components/dialog";
import { cn } from "@pryntkit/ui/lib/utils";
import { AlertTriangle, Check, ChevronDown, ChevronLeft, Download, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { ApiError, apiFetch } from "@/lib/api";
import { loadDesignFonts } from "@/lib/google-fonts";
import { FieldInput } from "./field-input";
import { GUEST_UPLOADS } from "./image-field";
import { pageSections } from "./page-sections";
import { createEditorStore, type SaveStatus } from "./store";

export interface EditorDesign {
  id: string;
  title: string;
  revision: number;
  values: FieldValues;
  template: { slug: string; title: string; access: "free" | "premium"; sizeLabel: string; availableFormats?: string[]; availableSizes?: ExportSize[] };
  document: DesignDocument;
  fields: TemplateField[];
  access: { canEdit: boolean; canDownload: boolean; reason: string | null; expiresAt: string | null };
}

interface ExportSize { label: string; width: number; height: number; unit: "mm" | "px" }
const FORMAT_CHOICES = [
  { id: "PDF", label: "Print-ready PDF", help: "PDF at the selected size, ready for print." },
  { id: "PDF_BLEED", label: "PDF with bleed", help: "Includes bleed and crop marks for the print shop." },
  { id: "PNG", label: "PNG for social media", help: "High-resolution PNG image for sharing." },
  { id: "DOCX", label: "Word document", help: "Opens in Microsoft Word with each design page included." },
] as const;

const exportSizeKey = (size: ExportSize) => `${size.label}|${size.width}|${size.height}|${size.unit}`;

/** Guest editing (free templates, signed out): the draft lives in this browser until sign-in. */
export interface GuestMode {
    /** Session cache key for guest autosaves. */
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
  const [downloadOpen, setDownloadOpen] = useState(false);
  const availableFormats = useMemo(() => {
    const choices = FORMAT_CHOICES.filter((format) => design.document.physical.unit === "mm" || !format.id.startsWith("PDF"));
    const configured = design.template.availableFormats?.filter((format) => choices.some((choice) => choice.id === format));
    return configured?.length ? choices.filter((choice) => configured.includes(choice.id)) : choices.filter((choice) => choice.id === (design.document.physical.unit === "mm" ? "PDF_BLEED" : "PNG") || choice.id === "PNG");
  }, [design.template.availableFormats, design.document.physical.unit]);
  const availableSizes = useMemo<ExportSize[]>(() => design.template.availableSizes?.length ? design.template.availableSizes : [{
    label: design.template.sizeLabel,
    width: design.document.physical.width,
    height: design.document.physical.height,
    unit: design.document.physical.unit,
  }], [design.template.availableSizes, design.template.sizeLabel, design.document.physical]);
  const [selectedFormats, setSelectedFormats] = useState<string[]>(() => {
    const formats = design.template.availableFormats ?? (design.document.physical.unit === "mm" ? ["PDF_BLEED", "PNG"] : ["PNG"]);
    const visible = formats.filter((format) => FORMAT_CHOICES.some((choice) => choice.id === format));
    return visible.length ? visible : [design.document.physical.unit === "mm" ? "PDF_BLEED" : "PNG"];
  });
  const [selectedSizeKey, setSelectedSizeKey] = useState(() => exportSizeKey(design.template.availableSizes?.[0] ?? {
    label: design.template.sizeLabel,
    width: design.document.physical.width,
    height: design.document.physical.height,
    unit: design.document.physical.unit,
  }));
  useEffect(() => {
    setSelectedFormats((current) => {
      const next = current.filter((format) => availableFormats.some((choice) => choice.id === format));
      return next.length ? next : availableFormats.slice(0, 1).map((format) => format.id);
    });
    if (!availableSizes.some((size) => exportSizeKey(size) === selectedSizeKey) && availableSizes[0]) {
      setSelectedSizeKey(exportSizeKey(availableSizes[0]));
    }
  }, [availableFormats, availableSizes, selectedSizeKey]);
  const [store] = useState(() => createEditorStore({ values: design.values, title: design.title, revision: design.revision }));
  const state = useStore(store);
  const { values, page, status } = state;
  const readOnly = !design.access.canEdit;
  const canStartDownload = design.access.canDownload || !!guest;
  const [resetOpen, setResetOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mobileStep, setMobileStep] = useState(0);
  // Multi-page templates: which page's field section is expanded (follows the page being previewed).
  const [openSection, setOpenSection] = useState<number | null>(() => pageSections(design.document, design.fields)[0]?.page ?? null);
  const inFlight = useRef<Promise<boolean> | null>(null);

  // Live preview: the same renderer the server uses for downloads.
  const resolved = useMemo(() => applyFields(design.document, design.fields, values), [design, values]);
  useEffect(() => { loadDesignFonts(design.document); }, [design.document]);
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
  const allPreviewSvgs = useMemo(
    () => resolved.pages.map((_, pageIndex) => renderSvg(resolved, { page: pageIndex, imageResolver: imageUrl })),
    [resolved],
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
        sessionStorage.setItem(guest.storageKey, JSON.stringify(draft));
      } catch {
        // Session cache can be unavailable; the edits are still available in memory.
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

  // Signed-in designs save to the server; guest edits autosave to this tab's session cache.
  useEffect(() => {
    if (status !== "unsaved" || readOnly) return;
    const timer = setTimeout(() => void flush(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [values, state.title, status, flush, readOnly, guest]);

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

  async function downloadSelected() {
    if (!(await flush())) return;
    if (guest && !guest.downloadWithoutAccount) {
      setDownloadOpen(false);
      setSignInOpen(true);
      return;
    }
    const base = (design.title || design.template.slug).replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "design";
    const size = availableSizes.find((item) => exportSizeKey(item) === selectedSizeKey) ?? availableSizes[0]!;
    const sizeSuffix = size.label.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");
    const exportDocument: DesignDocument = { ...resolved, physical: { width: size.width, height: size.height, unit: size.unit } };
    setDownloadOpen(false);
    setExporting(true);
    try {
      for (const format of selectedFormats) {
        if (format === "PDF" || format === "PDF_BLEED") {
          const withBleed = format === "PDF_BLEED";
          saveBlob(await exportPdf(exportDocument, { bleed: withBleed, cropMarks: withBleed, title: design.title }), `${base}-${sizeSuffix}${withBleed ? "-bleed" : ""}.pdf`);
        } else if (format === "PNG") {
          for (let pageIndex = 0; pageIndex < exportDocument.pages.length; pageIndex++) {
            const dpi = exportDocument.physical.unit === "mm" ? 300 : undefined;
            const blob = await exportRaster(exportDocument, { page: pageIndex, dpi, format: "png" });
            saveBlob(blob, `${base}-${sizeSuffix}${exportDocument.pages.length > 1 ? `-page-${pageIndex + 1}` : ""}.png`);
          }
        } else if (format === "DOCX") {
          saveBlob(await exportDocx(exportDocument, design.title), `${base}-${sizeSuffix}.docx`);
        }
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
  useEffect(() => {
    setMobileStep((step) => Math.min(step, Math.max(visibleFields.length - 1, 0)));
  }, [visibleFields.length]);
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
      <aside className="grid content-start gap-6 border-b bg-background p-6 pb-28 lg:h-[calc(100svh-5rem)] lg:overflow-y-auto lg:border-r lg:border-b-0 lg:pb-6">
        <div className="grid gap-1">
          <div className="flex items-center justify-between gap-2">
            <Link to={`/templates/${design.template.slug}`} className="truncate text-xs text-muted-foreground hover:text-foreground">
              {design.template.title} · {design.template.sizeLabel}
            </Link>
            <SaveIndicator status={status} message={state.message} onRetry={() => void flush()} onReload={() => window.location.reload()} />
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
              Your edits autosave in this tab session. Guest photos stay only in this editing session, so download before refreshing or leaving.
              {guest.downloadWithoutAccount ? " Download without an account." : <> <a href={guest.signInHref} className="font-medium underline underline-offset-4"> Sign in</a> to download.</>}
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

        <fieldset disabled={readOnly} className="hidden gap-6 lg:grid">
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

        <fieldset disabled={readOnly} className="grid gap-5 lg:hidden">
          <legend className="sr-only">Editable fields</legend>
          {visibleFields.length > 0 ? (
            <>
              <p className="text-xs font-medium text-muted-foreground">Step {Math.min(mobileStep + 1, visibleFields.length)} of {visibleFields.length}</p>
              {renderField(visibleFields[Math.min(mobileStep, visibleFields.length - 1)]!)}
            </>
          ) : <p className="text-sm text-muted-foreground">No editable fields in this design.</p>}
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
      <section className="hidden min-w-0 flex-col bg-surface lg:flex lg:h-[calc(100svh-5rem)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-background px-4 py-2">
          <p className="text-xs text-muted-foreground">
            Preview{design.document.pages.length > 1 ? ` · page ${page + 1} of ${design.document.pages.length}` : ""}
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={exporting || !canStartDownload || !availableFormats.length || Object.keys(clientErrors).length > 0} onClick={() => setDownloadOpen(true)}>
              <Download /> {exporting ? "Preparing…" : "Download"}
            </Button>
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

      <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[1fr_1.4fr] gap-3 border-t bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur lg:hidden">
        <Button type="button" variant="secondary" onClick={() => setPreviewOpen(true)}>Preview</Button>
        {mobileStep > 0 && visibleFields.length > 0 && (
          <Button type="button" variant="secondary" className="absolute -top-12 left-3 shadow-sm" onClick={() => setMobileStep((step) => Math.max(0, step - 1))}>
            <ChevronLeft /> Back
          </Button>
        )}
        {visibleFields.length > 0 && mobileStep < visibleFields.length - 1 ? (
          <Button type="button" disabled={!!errors[visibleFields[mobileStep]?.key ?? ""]} onClick={() => setMobileStep((step) => Math.min(step + 1, visibleFields.length - 1))}>
            Next
          </Button>
        ) : (
          <Button type="button" disabled={exporting || !canStartDownload || !availableFormats.length || Object.keys(clientErrors).length > 0} onClick={() => setDownloadOpen(true)}>
            <Download /> {exporting ? "Preparing…" : "Download"}
          </Button>
        )}
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[92svh] overflow-hidden sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Design preview</DialogTitle>
            <DialogDescription>{allPreviewSvgs.length > 1 ? `Scroll to review all ${allPreviewSvgs.length} pages.` : "Review your design before downloading."}</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[72svh] gap-5 overflow-y-auto rounded-lg bg-surface p-3 sm:p-5">
            {allPreviewSvgs.map((svg, index) => (
              <div key={design.document.pages[index]?.id ?? index} className="grid gap-2">
                {allPreviewSvgs.length > 1 && <p className="text-xs text-muted-foreground">{design.document.pages[index]?.name ?? `Page ${index + 1}`}</p>}
                <div className="flex justify-center [&>svg]:h-auto [&>svg]:w-full [&>svg]:max-w-full [&>svg]:shadow-lg" dangerouslySetInnerHTML={{ __html: svg }} />
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={downloadOpen} onOpenChange={setDownloadOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Download your design</DialogTitle>
            <DialogDescription>Choose a size and one or more file formats for this design.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 py-2">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Design size</span>
              <select className="h-10 rounded-lg border bg-background px-3" value={selectedSizeKey} disabled={availableSizes.length <= 1} onChange={(event) => setSelectedSizeKey(event.target.value)}>
                {availableSizes.map((size) => <option key={exportSizeKey(size)} value={exportSizeKey(size)}>{size.label} ({size.width} × {size.height} {size.unit})</option>)}
              </select>
              {availableSizes.length <= 1 && <span className="text-xs text-muted-foreground">This template has one available size, selected automatically.</span>}
            </label>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">File formats</legend>
              {availableFormats.map((format) => (
                <label key={format.id} className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
                  <input className="mt-1" type="checkbox" checked={selectedFormats.includes(format.id)} onChange={(event) => setSelectedFormats((current) => event.target.checked ? [...current, format.id] : current.filter((item) => item !== format.id))} />
                  <span><span className="block font-medium">{format.label}</span><span className="block text-xs text-muted-foreground">{format.help}</span></span>
                </label>
              ))}
            </fieldset>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
            <Button disabled={!selectedFormats.length || exporting} onClick={() => void downloadSelected()}>{exporting ? "Preparing…" : "Download"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {guest && !guest.downloadWithoutAccount && (
        <Dialog open={signInOpen} onOpenChange={setSignInOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Sign in to download</DialogTitle>
              <DialogDescription>
                This template is free. Sign in or create a free account to download it. Your edits remain in this tab session.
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
  status,
  message,
  onRetry,
  onReload,
}: {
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
        {STATUS_TEXT[status]}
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
