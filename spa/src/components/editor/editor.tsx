import {
  applyFields,
  defaultValues,
  parseRichTextValue,
  type DesignDocument,
  type FieldValues,
  isFieldVisible,
  type TemplateField,
  validateValues,
} from "@pryntkit/design-schema";
import { renderSvg, textWarnings } from "@pryntkit/renderer";
import { exportDocx, exportPdf, exportRaster, imageUrl, saveBlob } from "@/lib/export";
import { zipSync } from "fflate";
import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@pryntkit/ui/components/dialog";
import { cn } from "@pryntkit/ui/lib/utils";
import { AlertTriangle, Check, ChevronLeft, Download, Info, LayoutGrid, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { ApiError, apiFetch } from "@/lib/api";
import { loadDesignFonts } from "@/lib/google-fonts";
import { FieldInput } from "./field-input";
import { GUEST_UPLOADS } from "./image-field";
import { createEditorStore, type SaveStatus } from "./store";

export interface EditorDesign {
  id: string;
  slug: string;
  title: string;
  revision: number;
  values: FieldValues;
  template: { slug: string; title: string; access: "free" | "premium"; sizeLabel: string; availableFormats?: string[]; availableSizes?: ExportSize[] };
  document: DesignDocument;
  fields: TemplateField[];
  access: { canEdit: boolean; canDownload: boolean; reason: string | null; expiresAt: string | null };
}

interface ExportSize { label: string; width: number; height: number; unit: "mm" | "px"; variantId?: string }
const FORMAT_CHOICES = [
  { id: "PDF", label: "PDF without bleed", help: "Standard PDF at the selected size, without bleed or crop marks." },
  { id: "PDF_BLEED", label: "PDF with bleed", help: "Includes bleed and crop marks for the print shop." },
  { id: "PNG", label: "PNG for social media", help: "High-quality PNG: 600 DPI for print sizes or 3× resolution for screen designs." },
  { id: "DOCX", label: "Word document", help: "Opens in Microsoft Word with each design page included." },
] as const;

const exportSizeKey = (size: ExportSize) => `${size.variantId ?? "scaled"}|${size.label}|${size.width}|${size.height}|${size.unit}`;

function parsePageSelection(value: string, pageCount: number): { pages: number[]; error: string | null } {
  if (!value.trim()) return { pages: [], error: "Enter at least one page number." };
  const pages = new Set<number>();
  for (const part of value.split(",")) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
    if (!match) return { pages: [], error: "Use page numbers and ranges like 1-3, 5." };
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (first < 1 || last < first || last > pageCount) return { pages: [], error: "Choose pages between 1 and " + pageCount + "." };
    for (let page = first; page <= last; page += 1) pages.add(page - 1);
  }
  return { pages: [...pages].sort((a, b) => a - b), error: null };
}
/** Guest editing (free templates, signed out): the draft lives in this browser until sign-in. */
export interface GuestMode {
  /** Session cache key for guest autosaves. */
  storageKey: string;
  /** Short-lived full draft used only while a guest signs in to download. */
  handoffStorageKey: string;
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
    const selected = configured?.length
      ? choices.filter((choice) => configured.includes(choice.id))
      : choices.filter((choice) => choice.id === (design.document.physical.unit === "mm" ? "PDF_BLEED" : "PNG") || choice.id === "PNG");
    // Always offer a standard PDF for print-size designs, even when an older template only configured bleed PDF.
    if (design.document.physical.unit === "mm" && !selected.some((choice) => choice.id === "PDF")) {
      const pdf = choices.find((choice) => choice.id === "PDF");
      if (pdf) selected.unshift(pdf);
    }
    return selected;
  }, [design.template.availableFormats, design.document.physical.unit]);
  const availableSizes = useMemo<ExportSize[]>(() => design.document.variantMode === "PAGES" ? [{
    label: design.template.sizeLabel, width: design.document.physical.width, height: design.document.physical.height, unit: design.document.physical.unit,
  }] : design.document.sizeVariants?.length ? [
    { label: design.template.sizeLabel, width: design.document.physical.width, height: design.document.physical.height, unit: design.document.physical.unit, variantId: "primary" },
    ...design.document.sizeVariants.map((variant) => ({ label: variant.label, width: variant.physical.width, height: variant.physical.height, unit: variant.physical.unit, variantId: variant.id })),
  ] : design.template.availableSizes?.length ? design.template.availableSizes : [{
    label: design.template.sizeLabel,
    width: design.document.physical.width,
    height: design.document.physical.height,
    unit: design.document.physical.unit,
  }], [design.document, design.template.availableSizes, design.template.sizeLabel]);
  const [selectedFormats, setSelectedFormats] = useState<string[]>(() => {
    const formats = design.template.availableFormats ?? (design.document.physical.unit === "mm" ? ["PDF_BLEED", "PNG"] : ["PNG"]);
    const visible = formats.filter((format) => FORMAT_CHOICES.some((choice) => choice.id === format));
    return visible.length ? visible : [design.document.physical.unit === "mm" ? "PDF_BLEED" : "PNG"];
  });
  const [selectedSizeKey, setSelectedSizeKey] = useState(() => exportSizeKey({
    label: design.template.sizeLabel,
    width: design.document.physical.width,
    height: design.document.physical.height,
    unit: design.document.physical.unit,
    variantId: design.document.sizeVariants?.length ? "primary" : undefined,
  }));
  const selectedSize = availableSizes.find((size) => exportSizeKey(size) === selectedSizeKey) ?? availableSizes[0]!;
  const selectedSizeDocument = selectedSize.variantId === "primary" ? design.document : selectedSize.variantId
    ? (() => { const variant = design.document.sizeVariants?.find((item) => item.id === selectedSize.variantId); return variant ? { schemaVersion: 1 as const, canvas: variant.canvas, physical: variant.physical, bleed: variant.bleed, pages: variant.pages } : design.document; })()
    : design.document;
  const [downloadAllPages, setDownloadAllPages] = useState(true);
  const [specificPageText, setSpecificPageText] = useState("1");
  const pageSelection = useMemo(() => parsePageSelection(specificPageText, selectedSizeDocument.pages.length), [specificPageText, selectedSizeDocument.pages.length]);
  const selectedPageIndices = downloadAllPages ? selectedSizeDocument.pages.map((_, index) => index) : pageSelection.pages;
  const [pageByPagePreview, setPageByPagePreview] = useState(false);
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
  const [infoOpen, setInfoOpen] = useState(false);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [mobileStep, setMobileStep] = useState(0);
  const [formLayouts, setFormLayouts] = useState<Record<string, { columns: number; gap: number }>>({});
  const inFlight = useRef<Promise<boolean> | null>(null);
  const physical = design.document.physical;
  const orientation = physical.width === physical.height ? "Square" : physical.width > physical.height ? "Landscape" : "Portrait";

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
    () => previewOpen ? resolved.pages.map((_, pageIndex) => renderSvg(resolved, { page: pageIndex, imageResolver: imageUrl })) : [],
    [previewOpen, resolved],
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
        sessionStorage.removeItem(guest.handoffStorageKey);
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
      const current = store.getState();
      try {
        sessionStorage.setItem(guest.handoffStorageKey, JSON.stringify({
          values: current.values,
          title: current.title.trim() || design.template.title,
        }));
        setHandoffError(null);
      } catch {
        setHandoffError("This design is too large to keep safely while you sign in. Keep this tab open and remove one or more photos before trying again.");
      }
      setDownloadOpen(false);
      setSignInOpen(true);
      return;
    }
    const base = (design.title || design.template.slug).replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "design";
    const size = availableSizes.find((item) => exportSizeKey(item) === selectedSizeKey) ?? availableSizes[0]!;
    const sizeSuffix = size.label.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");
    const sizeDesign = size.variantId ? applyFields(selectedSizeDocument, design.fields, store.getState().values) : resolved;
    const exportDocument: DesignDocument = { ...sizeDesign, pages: sizeDesign.pages.filter((_, index) => selectedPageIndices.includes(index)), physical: { width: size.width, height: size.height, unit: size.unit } };
    setDownloadOpen(false);
    setExporting(true);
    try {
      const files: Record<string, { data: Uint8Array; type: string }> = {};
      const addFile = async (name: string, blob: Blob) => { files[name] = { data: new Uint8Array(await blob.arrayBuffer()), type: blob.type }; };
      for (const format of selectedFormats) {
        if (format === "PDF" || format === "PDF_BLEED") {
          const withBleed = format === "PDF_BLEED";
          await addFile(`${base}-${sizeSuffix}${withBleed ? "-bleed" : ""}.pdf`, await exportPdf(exportDocument, { bleed: withBleed, cropMarks: withBleed, title: design.title }));
        } else if (format === "PNG") {
          for (let pageIndex = 0; pageIndex < exportDocument.pages.length; pageIndex++) {
            const printSize = exportDocument.physical.unit === "mm";
            const blob = await exportRaster(exportDocument, { page: pageIndex, dpi: printSize ? 600 : undefined, scale: printSize ? undefined : 3, format: "png" });
            await addFile(`${base}-${sizeSuffix}${exportDocument.pages.length > 1 ? `-page-${selectedPageIndices[pageIndex]! + 1}` : ""}.png`, blob);
          }
        } else if (format === "DOCX") {
          await addFile(`${base}-${sizeSuffix}.docx`, await exportDocx(exportDocument, design.title));
        }
      }
      const entries = Object.entries(files);
      if (entries.length === 1) {
        const [filename, file] = entries[0]!;
        const fileBuffer = new ArrayBuffer(file.data.byteLength);
        new Uint8Array(fileBuffer).set(file.data);
        saveBlob(new Blob([fileBuffer], { type: file.type }), filename);
      } else if (entries.length > 1) {
        const archive = zipSync(Object.fromEntries(entries.map(([filename, file]) => [filename, file.data])), { level: 0 });
        const archiveBuffer = new ArrayBuffer(archive.byteLength);
        new Uint8Array(archiveBuffer).set(archive);
        saveBlob(new Blob([archiveBuffer], { type: "application/zip" }), `${base}-${sizeSuffix}.zip`);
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
      .filter((f) => (f.type === "text" || f.type === "multiline" || f.type === "richtext") && values[f.key]?.trim())
      .slice(0, 12)
      .map((f) => [f.label.slice(0, 80), (f.type === "richtext" ? parseRichTextValue(values[f.key]!).text : values[f.key]!).slice(0, 300)]),
  );
  const errors = { ...clientErrors, ...Object.fromEntries(Object.entries(state.serverErrors).filter(([, v]) => v)) };
  const stepNumbers = [...new Set(visibleFields.map((field) => field.step ?? 1))].sort((a, b) => a - b);
  const stepSignature = stepNumbers.join(",");
  const currentStepNumber = stepNumbers[Math.min(mobileStep, Math.max(stepNumbers.length - 1, 0))] ?? 1;
  const currentStepFields = visibleFields.filter((field) => (field.step ?? 1) === currentStepNumber);
  const formSections = currentStepFields.reduce<Array<{ name?: string; fields: typeof currentStepFields }>>((sections, field) => {
    if (!field.group) sections.push({ fields: [field] });
    else {
      const section = sections.find((item) => item.name === field.group);
      if (section) section.fields.push(field);
      else sections.push({ name: field.group, fields: [field] });
    }
    return sections;
  }, []);
  const isFirstStep = mobileStep === 0;
  const isFinalStep = mobileStep >= stepNumbers.length - 1;
  const canAdvance = currentStepFields.every((field) => !errors[field.key]);
  useEffect(() => {
    setMobileStep((step) => Math.min(step, Math.max(stepNumbers.length - 1, 0)));
  }, [stepSignature]);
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
      ai={!readOnly && field.aiEnabled ? { templateTitle: design.template.title, otherFields: aiOtherFields } : undefined}
    />
  );

  return (
    <div className="grid min-h-[calc(100svh-72px)] lg:min-h-[calc(100svh-5rem)] lg:grid-cols-[400px_1fr]">
      {/* Fields panel */}
      <aside className="grid content-start gap-6 border-b bg-background p-6 pb-28 lg:h-[calc(100svh-5rem)] lg:overflow-y-auto lg:border-r lg:border-b-0 lg:pb-6">
        <div className="grid gap-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <Link to={`/templates/${design.template.slug}`} className="truncate text-xs text-muted-foreground hover:text-foreground">
                {design.template.title} · {design.template.sizeLabel}
              </Link>
              <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" aria-label="Template information" onClick={() => setInfoOpen(true)}>
                <Info />
              </Button>
            </div>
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

        {readOnly ? (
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
          {stepNumbers.length > 1 && <StepProgress steps={stepNumbers.length} activeStep={mobileStep} />}
          {currentStepFields.length > 0 ? formSections.map((section, index) => {
            if (!section.name) return <div key={section.fields[0]?.key ?? index}>{section.fields.map(renderField)}</div>;
            const first = section.fields[0]!;
            const layout = formLayouts[section.name] ?? { columns: first.layoutColumns ?? 1, gap: first.layoutGap ?? 12 };
            return <section key={section.name} className="grid" style={{ gap: layout.gap }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{section.name}</h3>
                {first.allowLayoutChoice && <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <label className="flex items-center gap-1">Columns <select aria-label={`${section.name} columns`} className="h-7 rounded border bg-background px-1 text-foreground" value={layout.columns} onChange={(event) => setFormLayouts((current) => ({ ...current, [section.name!]: { ...layout, columns: Number(event.target.value) } }))}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>
                  <label className="flex items-center gap-1">Spacing <input aria-label={`${section.name} spacing`} type="range" min={0} max={48} step={4} value={layout.gap} onChange={(event) => setFormLayouts((current) => ({ ...current, [section.name!]: { ...layout, gap: Number(event.target.value) } }))} /></label>
                </div>}
              </div>
              <div className="grid" style={{ gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`, gap: layout.gap }}>{section.fields.map(renderField)}</div>
            </section>;
          }) : <p className="text-sm text-muted-foreground">No editable fields in this design.</p>}
        </fieldset>

        <div className="hidden grid-cols-2 gap-3 border-t pt-4 lg:grid">
          {!isFirstStep && <Button type="button" variant="secondary" onClick={() => setMobileStep((step) => Math.max(0, step - 1))}><ChevronLeft /> Previous</Button>}
          {!isFinalStep ? (
            <Button type="button" className={isFirstStep ? "col-start-2" : ""} disabled={!canAdvance} onClick={() => setMobileStep((step) => Math.min(step + 1, stepNumbers.length - 1))}>Next</Button>
          ) : (
            <Button type="button" className={isFirstStep ? "col-start-2" : ""} disabled={exporting || !canStartDownload || !availableFormats.length || Object.keys(clientErrors).length > 0} onClick={() => setDownloadOpen(true)}><Download /> {exporting ? "Preparing…" : "Download"}</Button>
          )}
        </div>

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

      <div className={cn("fixed inset-x-0 bottom-0 z-30 grid gap-3 border-t bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur lg:hidden", isFirstStep && !isFinalStep ? "grid-cols-[1fr_1.4fr]" : "grid-cols-2")}>
        {isFirstStep && <Button type="button" variant="secondary" onClick={() => setPreviewOpen(true)}>Preview</Button>}
        {!isFirstStep && <Button type="button" variant="secondary" onClick={() => setMobileStep((step) => Math.max(0, step - 1))}><ChevronLeft /> Previous</Button>}
        {!isFinalStep ? (
          <Button type="button" disabled={!canAdvance} onClick={() => setMobileStep((step) => Math.min(step + 1, stepNumbers.length - 1))}>Next</Button>
        ) : (
          <Button type="button" disabled={exporting || !canStartDownload || !availableFormats.length || Object.keys(clientErrors).length > 0} onClick={() => setDownloadOpen(true)}><Download /> {exporting ? "Preparing…" : "Download"}</Button>
        )}
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[92svh] overflow-hidden sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Design preview</DialogTitle>
            <DialogDescription>{allPreviewSvgs.length > 1 ? `Scroll to review all ${allPreviewSvgs.length} pages.` : "Review your design before downloading."}</DialogDescription>
          </DialogHeader>
          {allPreviewSvgs.length > 1 && <button type="button" role="switch" aria-checked={pageByPagePreview} aria-label="Show one page at a time" title="Show one page at a time" onClick={() => setPageByPagePreview((enabled) => !enabled)} className="inline-flex w-fit items-center gap-2 rounded-full p-1 text-muted-foreground transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><LayoutGrid className="ml-1 size-4" aria-hidden /><span className={cn("relative h-6 w-11 rounded-full transition-colors", pageByPagePreview ? "bg-primary" : "bg-muted-foreground/35")}><span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform", pageByPagePreview ? "translate-x-[22px]" : "translate-x-0.5")} /></span></button>}
          <div className={cn("max-h-[72svh] gap-5 overflow-auto rounded-lg bg-surface p-3 sm:p-5", pageByPagePreview ? "flex snap-x snap-mandatory overflow-y-hidden" : "grid overflow-x-hidden")}>
            {allPreviewSvgs.map((svg, index) => (
              <div key={design.document.pages[index]?.id ?? index} className={cn("grid w-full gap-2", pageByPagePreview && "min-w-full shrink-0 snap-center")}>
                {allPreviewSvgs.length > 1 && <p className="text-xs text-muted-foreground">{design.document.pages[index]?.name ?? `Page ${index + 1}`}</p>}
                <div className="flex justify-center [&>svg]:h-auto [&>svg]:w-full [&>svg]:max-w-full [&>svg]:shadow-lg" dangerouslySetInnerHTML={{ __html: svg }} />
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{design.template.title}</DialogTitle>
            <DialogDescription>Template specifications</DialogDescription>
          </DialogHeader>
          <dl className="grid divide-y rounded-md border px-4 text-sm">
            <div className="flex items-center justify-between gap-4 py-3"><dt className="text-muted-foreground">Size</dt><dd className="text-right font-medium">{design.template.sizeLabel || "Custom size"}</dd></div>
            <div className="flex items-center justify-between gap-4 py-3"><dt className="text-muted-foreground">Dimensions</dt><dd className="text-right font-medium">{physical.width} × {physical.height} {physical.unit}</dd></div>
            <div className="flex items-center justify-between gap-4 py-3"><dt className="text-muted-foreground">Orientation</dt><dd className="text-right font-medium">{orientation}</dd></div>
            <div className="flex items-center justify-between gap-4 py-3"><dt className="text-muted-foreground">Pages</dt><dd className="text-right font-medium">{design.document.pages.length}</dd></div>
          </dl>
          <DialogFooter><DialogClose asChild><Button variant="secondary">Close</Button></DialogClose></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={downloadOpen} onOpenChange={setDownloadOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Download your design</DialogTitle>
            <DialogDescription>Choose pages, a size and one or more file formats for this design.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 py-2">
            {selectedSizeDocument.pages.length > 1 && <fieldset className="grid gap-2"><legend className="mb-1 text-sm font-medium">Pages to download</legend><label className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input type="radio" name="download-pages" checked={downloadAllPages} onChange={() => setDownloadAllPages(true)} />All pages</label><label className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input type="radio" name="download-pages" checked={!downloadAllPages} onChange={() => setDownloadAllPages(false)} />Select specific pages</label>{!downloadAllPages && <label className="grid gap-1.5 text-sm"><span className="font-medium">Page numbers</span><input type="text" value={specificPageText} onChange={(event) => setSpecificPageText(event.target.value)} placeholder="1-3, 5" aria-invalid={!!pageSelection.error} className="h-10 rounded-lg border bg-background px-3 aria-[invalid=true]:border-destructive" /><span className="text-xs text-muted-foreground">Examples: 1-3, 1,3 or 1-4,7. This size has {selectedSizeDocument.pages.length} pages.</span>{pageSelection.error && <span role="alert" className="text-xs text-destructive">{pageSelection.error}</span>}</label>}</fieldset>}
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
              {(selectedFormats.length > 1 || selectedPageIndices.length > 1 && selectedFormats.includes("PNG")) && <p className="text-xs text-muted-foreground">Multiple files will be bundled into one ZIP download.</p>}
            </fieldset>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
            <Button disabled={!selectedFormats.length || !selectedPageIndices.length || (!downloadAllPages && !!pageSelection.error) || exporting} onClick={() => void downloadSelected()}>{exporting ? "Preparing…" : "Download"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {guest && !guest.downloadWithoutAccount && (
        <Dialog open={signInOpen} onOpenChange={setSignInOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Sign in to download</DialogTitle>
              <DialogDescription>
                This template is free. Sign in or create a free account to download it. Your design and photos will be carried into your account.
              </DialogDescription>
            </DialogHeader>
            {handoffError && <p role="alert" className="text-sm text-destructive">{handoffError}</p>}
            <DialogFooter>
              <Button asChild variant="secondary">
                <a href={guest.signUpHref} aria-disabled={!!handoffError} onClick={(event) => handoffError && event.preventDefault()}>Create account</a>
              </Button>
              <Button asChild>
                <a href={guest.signInHref} aria-disabled={!!handoffError} onClick={(event) => handoffError && event.preventDefault()}>Sign in</a>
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

function StepProgress({ steps, activeStep }: { steps: number; activeStep: number }) {
  return (
    <ol aria-label={`Form step ${activeStep + 1} of ${steps}`} className="flex w-full items-center">
      {Array.from({ length: steps }, (_, index) => (
        <li key={index} className="flex min-w-0 flex-1 items-center last:flex-none">
          <span
            aria-current={index === activeStep ? "step" : undefined}
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-full border-[3px] bg-background text-sm",
              index <= activeStep ? "border-primary text-primary-text" : "border-border text-muted-foreground",
            )}
          >
            {index + 1}
          </span>
          {index < steps - 1 && <span aria-hidden className={cn("mx-1 h-1 min-w-3 flex-1", index < activeStep ? "bg-primary" : "bg-border")} />}
        </li>
      ))}
    </ol>
  );
}
