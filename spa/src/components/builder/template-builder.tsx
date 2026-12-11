import { applyFields, defaultValues, type DesignDocument, type DesignElement, type DesignSizeVariant, type TemplateField } from "@pryntkit/design-schema";
import { previewJpegDataUrl } from "@/lib/export";
import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import {
  CalendarDays,
  Check,
  Copy,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Plus,
  QrCode,
  Redo2,
  Shapes,
  Smile,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { useStore } from "zustand";
import { ApiError, apiFetch } from "@/lib/api";
import { loadDesignFonts } from "@/lib/google-fonts";
import { AssetPicker } from "./asset-picker";
import { type BuilderEndpoints, BuilderEndpointsContext, STAFF_BUILDER } from "./builder-endpoints";
import { BuilderCanvas } from "./builder-canvas";
import { groupSelection, ungroupSelection } from "./align-panel";
import { createBuilderStore, type Snapshot, uniqueGroupId, uniqueId } from "./builder-store";
import { CustomerPreview } from "./customer-preview";
import { FieldsPanel } from "./fields-panel";
import { IconsDialog, ShapesDialog } from "./insert-dialogs";
import { type LayerAction, LayersPanel } from "./layers-panel";
import { PropertiesPanel } from "./properties-panel";

export interface BuilderData {
  template: { id: string; slug: string; title: string; status: string; sizeLabel: string; access: "FREE" | "PREMIUM"; priceCents: number; isPrivate: boolean; allowGuestDownload: boolean; accessDays: number; availableFormats?: string[]; availableSizes?: ExportSize[] };
  document: DesignDocument;
  fields: TemplateField[];
  publishedVersion: number | null;
  hasUnpublishedChanges: boolean;
}

interface ExportSize { label: string; width: number; height: number; unit: "mm" | "px" }
const EXPORT_FORMATS = [
  { id: "PDF", label: "PDF without bleed", hint: "Standard PDF without extra bleed or crop marks." },
  { id: "PDF_BLEED", label: "PDF with bleed", hint: "Adds bleed and crop marks for print shops." },
  { id: "PNG", label: "PNG for social media", hint: "High-resolution image for sharing." },
  { id: "DOCX", label: "Word document", hint: "Word file containing each finished page." },
] as const;
const STANDARD_EXPORT_SIZES: ExportSize[] = [
  { label: "A5", width: 148, height: 210, unit: "mm" },
  { label: "A4", width: 210, height: 297, unit: "mm" },
  { label: "A3", width: 297, height: 420, unit: "mm" },
  { label: "A2", width: 420, height: 594, unit: "mm" },
  { label: "A4 landscape", width: 297, height: 210, unit: "mm" },
  { label: "Business card", width: 85, height: 55, unit: "mm" },
  { label: "5 × 7 in", width: 127, height: 178, unit: "mm" },
  { label: "DL", width: 99, height: 210, unit: "mm" },
  { label: "Roll-up 850 × 2000 mm", width: 850, height: 2000, unit: "mm" },
  { label: "Instagram post", width: 1080, height: 1080, unit: "px" },
  { label: "Instagram story", width: 1080, height: 1920, unit: "px" },
  { label: "Facebook post", width: 1200, height: 630, unit: "px" },
];
const sizeVariantKey = (size: ExportSize) => `${size.label}|${size.width}|${size.height}|${size.unit}`;

function resizeVariantDocument(doc: DesignDocument, size: ExportSize): DesignSizeVariant {
  const canvasWidth = size.width > size.height ? 850 : 600;
  const canvasHeight = canvasWidth * size.height / size.width;
  const sx = canvasWidth / doc.canvas.width;
  const sy = canvasHeight / doc.canvas.height;
  const scaled = structuredClone(doc);
  for (const p of scaled.pages) for (const el of p.elements) {
    el.x *= sx; el.y *= sy; el.width *= sx; el.height *= sy;
    if (el.type === "text") {
      el.fontSize *= Math.min(sx, sy);
      el.textSpanStyles = el.textSpanStyles?.map((span) => span.fontSize ? { ...span, fontSize: span.fontSize * Math.min(sx, sy) } : span);
    }
  }
  for (const p of scaled.pages) for (const section of p.sections ?? []) {
    section.x *= sx; section.y *= sy; section.width *= sx; section.height *= sy;
  }
  return { id: `size-${crypto.randomUUID()}`, label: size.label, canvas: { width: canvasWidth, height: canvasHeight }, physical: { width: size.width, height: size.height, unit: size.unit }, bleed: scaled.bleed ?? 0, pages: scaled.pages };
}

const sameSize = (a: ExportSize, b: ExportSize) => a.unit === b.unit && a.width === b.width && a.height === b.height;

/** Field defaults follow the element's current design (so editing the artwork never leaves stale defaults). */
function syncDefaults(s: Snapshot): Snapshot {
  const els = new Map(s.doc.pages.flatMap((p) => p.elements.map((e) => [e.id, e] as const)));
  return {
    doc: s.doc,
    fields: s.fields.map((f) => {
      const t = f.targets[0];
      const el = t && els.get(t.elementId);
      if (!el || f.type === "date" || f.type === "image") return f;
      if (t.property === "visible") return { ...f, default: el.visible === false ? "false" : "true" };
      const v = (el as unknown as Record<string, unknown>)[t.property];
      return typeof v === "string" ? { ...f, default: v } : f;
    }),
  };
}

const AUTOSAVE_MS = 2000;

export function TemplateBuilder({ data, endpoints = STAFF_BUILDER }: { data: BuilderData; endpoints?: BuilderEndpoints }) {
  const [initialPrimary] = useState(() => { const { sizeVariants: _variants, ...primary } = data.document; return primary as DesignDocument; });
  const [primaryDocument, setPrimaryDocument] = useState<DesignDocument>(initialPrimary);
  const [sizeVariants, setSizeVariants] = useState<DesignSizeVariant[]>(() => data.document.sizeVariants ?? []);
  const [activeSizeId, setActiveSizeId] = useState("primary");
  const [newVariantSize, setNewVariantSize] = useState("");
  const [store] = useState(() => createBuilderStore({ doc: initialPrimary, fields: data.fields }));
  const doc = useStore(store, (s) => s.doc);
  const page = useStore(store, (s) => s.page);
  const selectedIds = useStore(store, (s) => s.selectedIds);
  const dirty = useStore(store, (s) => s.dirty);
  const revision = useStore(store, (s) => s.revision);
  const canUndo = useStore(store, (s) => s.past.length > 0);
  const canRedo = useStore(store, (s) => s.future.length > 0);
  const [zoom, setZoom] = useState(() => Math.min(1, 620 / Math.max(data.document.canvas.width, data.document.canvas.height * 0.75)));
  const [tab, setTab] = useState<"design" | "fields" | "settings">("design");

  const variantAsDocument = (variant: DesignSizeVariant): DesignDocument => ({ schemaVersion: 1, canvas: variant.canvas, physical: variant.physical, bleed: variant.bleed, pages: variant.pages, variantMode: data.document.variantMode ?? "SIZES" });
  function switchSize(id: string) {
    if (id === activeSizeId) return;
    const current = store.getState().doc;
    if (activeSizeId === "primary") {
      // Keep the base layout current while the author edits alternate sizes.
      setPrimaryDocument({ ...current });
    } else {
      setSizeVariants((items) => items.map((item) => item.id === activeSizeId ? { ...item, canvas: current.canvas, physical: current.physical, bleed: current.bleed, pages: current.pages } : item));
    }
    const next = id === "primary" ? primaryDocument : variantAsDocument(sizeVariants.find((item) => item.id === id)!);
    store.getState().apply((snapshot) => ({ ...snapshot, doc: structuredClone(next) }));
    store.getState().setPage(0);
    setActiveSizeId(id);
  }
  function addSizeVariant() {
    const size = STANDARD_EXPORT_SIZES.find((item) => sizeVariantKey(item) === newVariantSize);
    if (!size) return;
    const variant = resizeVariantDocument(store.getState().doc, size);
    setSizeVariants((items) => [...items, variant]);
    setAccess((current) => ({ ...current, availableSizes: current.availableSizes.some((item) => sameSize(item, size)) ? current.availableSizes : [...current.availableSizes, size] }));
    if (activeSizeId === "primary") setPrimaryDocument(store.getState().doc);
    store.getState().apply((snapshot) => ({ ...snapshot, doc: variantAsDocument(variant) }));
    store.getState().setPage(0);
    setActiveSizeId(variant.id);
    setNewVariantSize("");
  }
  function documentWithVariants(current: DesignDocument) {
    const primary = activeSizeId === "primary" ? current : primaryDocument;
    const variants = sizeVariants.map((item) => activeSizeId === item.id ? { ...item, canvas: current.canvas, physical: current.physical, bleed: current.bleed, pages: current.pages } : item);
    return { ...primary, sizeVariants: variants } as DesignDocument;
  }

  useEffect(() => { loadDesignFonts(doc); }, [doc]);
  const [shapesOpen, setShapesOpen] = useState(false);
  const [iconsOpen, setIconsOpen] = useState(false);
  const [saveState, setSaveState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; message?: string }>({ kind: "idle" });
  const [problems, setProblems] = useState<string[]>([]);
  const [published, setPublished] = useState({ version: data.publishedVersion, pending: data.hasUnpublishedChanges });
  const [publishing, setPublishing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [copyTargetPage, setCopyTargetPage] = useState<number | null>(null);
  const [access, setAccess] = useState({
    visibility: data.template.isPrivate ? "PRIVATE" : "PUBLIC",
    tier: data.template.access,
    priceKes: Math.round(data.template.priceCents / 100),
    allowGuestDownload: data.template.allowGuestDownload,
    accessDays: data.template.accessDays || 7,
    availableFormats: data.document.physical.unit === "mm"
      ? [...new Set([...(data.template.availableFormats ?? ["PDF_BLEED", "PNG"]), "PDF"])]
      : data.template.availableFormats ?? ["PNG"],
    availableSizes: data.template.availableSizes?.length ? data.template.availableSizes : [{
      label: data.template.sizeLabel,
      width: data.document.physical.width,
      height: data.document.physical.height,
      unit: data.document.physical.unit,
    }],
  });
  const [accessSaving, setAccessSaving] = useState(false);
  const [accessMessage, setAccessMessage] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [shares, setShares] = useState<{ id: string; email: string; permission: string; revokedAt: string | null }[]>([]);

  useEffect(() => {
    if (tab !== "settings" || access.visibility !== "PRIVATE" || endpoints !== STAFF_BUILDER) return;
    void apiFetch<typeof shares>(`/admin/templates/${data.template.id}/shares`).then(setShares).catch((e) => setAccessMessage((e as Error).message));
  }, [tab, access.visibility, endpoints, data.template.id]);

  async function saveAccess() {
    setAccessSaving(true);
    setAccessMessage(null);
    try {
      await apiFetch(`${endpoints.templateBase}/${data.template.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          is_private: access.visibility === "PRIVATE",
          access: access.tier,
          price_cents: access.tier === "PREMIUM" ? Math.round(Number(access.priceKes) * 100) : 0,
          allow_guest_download: access.visibility === "PUBLIC" && access.tier === "FREE" && access.allowGuestDownload,
          access_days: Number(access.accessDays),
          available_formats: access.availableFormats,
          available_sizes: (doc.variantMode ?? (doc.pages.length > 1 ? "PAGES" : "SIZES")) === "SIZES" ? (sizeVariants.length ? [{ label: data.template.sizeLabel, ...initialPrimary.physical }, ...sizeVariants.map((variant) => ({ label: variant.label, ...variant.physical }))] : access.availableSizes) : [{ label: data.template.sizeLabel, ...initialPrimary.physical }],
        }),
      });
      setAccessMessage("Access settings saved.");
    } catch (e) {
      setAccessMessage(e instanceof Error ? e.message : "Couldn't save access settings.");
    } finally {
      setAccessSaving(false);
    }
  }

  async function inviteToTemplate() {
    try {
      await apiFetch(`/admin/templates/${data.template.id}/shares`, { method: "POST", body: JSON.stringify({ email: inviteEmail, permission: "USE" }) });
      setInviteEmail("");
      setShares(await apiFetch<typeof shares>(`/admin/templates/${data.template.id}/shares`));
      setAccessMessage("Invitation saved. The recipient can use the template after signing in with that email.");
    } catch (e) { setAccessMessage((e as Error).message); }
  }

  async function revokeInvite(id: string) {
    try {
      await apiFetch(`/admin/templates/${data.template.id}/shares/${id}`, { method: "DELETE" });
      setShares((list) => list.filter((share) => share.id !== id));
    } catch (e) { setAccessMessage((e as Error).message); }
  }

  const save = useCallback(async () => {
    const st = store.getState();
    const rev = st.revision;
    const snap = syncDefaults({ doc: documentWithVariants(st.doc), fields: st.fields });
    setSaveState({ kind: "saving" });
    try {
      const res = await apiFetch<{ savedAt: string; problems: string[] }>(`${endpoints.templateBase}/${data.template.id}/draft`, {
        method: "PUT",
        body: JSON.stringify({ document: snap.doc, fields: snap.fields }),
      });
      store.getState().markSaved(rev);
      setProblems(res.problems);
      setSaveState({ kind: "saved" });
      setPublished((p) => ({ ...p, pending: true }));
      return true;
    } catch (e) {
      setSaveState({ kind: "error", message: e instanceof ApiError && e.issues?.length ? e.issues.map((i) => `${i.path}: ${i.message}`).join("; ") : (e as Error).message });
      return false;
    }
  }, [store, data.template.id, endpoints.templateBase, activeSizeId, primaryDocument, sizeVariants]);

  // Autosave after a pause in editing.
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [revision, dirty, save]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => store.getState().dirty && e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [store]);

  async function publish() {
    setPublishing(true);
    try {
      if (store.getState().dirty && !(await save())) return;
      // Catalogue card image, rendered here with the same renderer, fonts and images customers see.
      const st = store.getState();
      const fullDoc = documentWithVariants(st.doc);
      const previewJpg = await previewJpegDataUrl(applyFields(st.doc, st.fields, defaultValues(st.fields))).catch(() => null);
      const res = await apiFetch<{ version: number; unchanged: boolean }>(`${endpoints.templateBase}/${data.template.id}/publish`, {
        method: "POST",
        body: JSON.stringify({ previewJpg, document: fullDoc }),
      });
      setPublished({ version: res.version, pending: false });
      setSaveState({ kind: "saved", message: res.unchanged ? "Already up to date" : `Published version ${res.version}` });
    } catch (e) {
      setSaveState({ kind: "error", message: e instanceof ApiError && e.issues?.length ? e.issues.map((i) => i.message).join("; ") : (e as Error).message });
    } finally {
      setPublishing(false);
    }
  }

  const W = doc.canvas.width;
  const H = doc.canvas.height;
  const sourceSize = { width: data.document.physical.width, height: data.document.physical.height, unit: data.document.physical.unit };
  const sourceRatio = sourceSize.width / sourceSize.height;
  const sizeChoices = STANDARD_EXPORT_SIZES.filter((size) => {
    if (size.unit !== sourceSize.unit) return false;
    const ratio = size.width / size.height;
    return Math.abs(Math.log(ratio / sourceRatio)) <= 0.025;
  });
  const availableSizeChoices = [
    ...sizeChoices,
    ...access.availableSizes.filter((size) => !sizeChoices.some((choice) => sameSize(choice, size))),
  ];
  const addElement = (make: (id: string) => DesignElement, prefix: string) =>
    store.getState().apply((s) => {
      const el = make(uniqueId(s.doc, prefix));
      s.doc.pages[page]!.elements.push(el);
      queueMicrotask(() => store.getState().select(el.id));
      return s;
    });

  const tools = [
    {
      label: "Text",
      icon: Type,
      add: () =>
        addElement((id) => ({ id, type: "text", x: W * 0.1, y: H * 0.1, width: W * 0.8, height: Math.round(W / 14) * 1.3, text: "Your headline", fontFamily: "sans", fontSize: Math.round(W / 14), fontWeight: 700, italic: false, color: "#171a20", align: "left", lineHeight: 1.2, letterSpacing: 0, uppercase: false }), "text"),
    },
    { label: "Shapes", icon: Shapes, add: () => setShapesOpen(true) },
    { label: "Icons", icon: Smile, add: () => setIconsOpen(true) },
    { label: "Image", icon: ImageIcon, add: () => setImagePickerOpen(true) },
    { label: "Photo frame", icon: ImagePlus, add: () => addElement((id) => ({ id, type: "image", x: W * 0.15, y: H * 0.15, width: W * 0.7, height: W * 0.5, src: "", fit: "cover", placeholder: "Add your photo" }), "photo") },
    {
      label: "Calendar",
      icon: CalendarDays,
      add: () =>
        addElement((id) => ({ id, type: "calendar", x: W * 0.15, y: H * 0.3, width: W * 0.7, height: W * 0.6, date: "2027-02-14", fontFamily: "sans", color: "#171a20", titleColor: "#171a20", weekdayColor: "#5c5e62", gridColor: "#171a20", gridWidth: Math.max(1, Math.round(W / 600)), marker: "heart", markerColor: "#d4202c", markerFilled: false, markerTextColor: "#ffffff", weekStart: "sunday", uppercase: true }), "calendar"),
    },
    { label: "QR code", icon: QrCode, add: () => addElement((id) => ({ id, type: "qr", x: W * 0.7, y: H - W * 0.3, width: W * 0.22, height: W * 0.22, content: "https://example.co.ke", foreground: "#111111", background: "#ffffff", errorCorrection: "M", quietZone: 4 }), "qr") },
  ];

  const layerAction = (id: string, action: LayerAction) =>
    store.getState().apply((s) => {
      const els = s.doc.pages[page]!.elements;
      const i = els.findIndex((e) => e.id === id);
      if (i < 0) return s;
      if (action === "lock") {
        const locking = els[i]!.locked !== true;
        const groupId = els[i]!.groupId;
        els[i] = { ...els[i]!, locked: locking || undefined };
        if (locking) queueMicrotask(() => store.getState().setSelection(store.getState().selectedIds.filter((selected) => {
          const selectedElement = els.find((el) => el.id === selected);
          return selected !== id && (!groupId || selectedElement?.groupId !== groupId);
        })));
      } else if (els[i]!.locked && action !== "toggle") {
        return s;
      } else if (action === "delete") {
        els.splice(i, 1);
        for (const f of s.fields) f.targets = f.targets.filter((t) => t.elementId !== id);
        s.fields = s.fields.filter((f) => f.targets.length > 0);
        queueMicrotask(() => store.getState().select(null));
      } else if (action === "duplicate-group") {
        const groupId = els[i]!.groupId;
        if (!groupId) return s;
        const members = els.filter((el) => el.groupId === groupId);
        const newGroupId = uniqueGroupId(s.doc);
        const insertAt = Math.max(...members.map((member) => els.indexOf(member))) + 1;
        const copies: DesignElement[] = [];
        for (const source of members) {
          const copy = { ...structuredClone(source), id: uniqueId(s.doc, source.type), groupId: newGroupId, x: source.x + 12, y: source.y + 12 } as DesignElement;
          els.push(copy);
          copies.push(copy);
        }
        els.splice(els.length - copies.length, copies.length);
        els.splice(insertAt, 0, ...copies);
        queueMicrotask(() => store.getState().setSelection(copies.map((copy) => copy.id)));
      } else if (action === "duplicate") {
        const copy = { ...structuredClone(els[i]!), id: uniqueId(s.doc, els[i]!.type), x: els[i]!.x + 12, y: els[i]!.y + 12 };
        els.splice(i + 1, 0, copy);
        queueMicrotask(() => store.getState().select(copy.id));
      } else if (action === "toggle") {
        els[i] = { ...els[i]!, visible: els[i]!.visible === false ? undefined : false };
      } else {
        const j = action === "up" ? i + 1 : i - 1;
        if (j >= 0 && j < els.length) [els[i], els[j]] = [els[j]!, els[i]!];
      }
      return s;
    });

  const copySelectionToPage = (targetPage: number) => {
    if (targetPage === page || selectedIds.length === 0) return;
    const selected = new Set(selectedIds);
    const copiedIds: string[] = [];
    store.getState().apply((s) => {
      const sourcePage = s.doc.pages[page];
      const destination = s.doc.pages[targetPage];
      if (!sourcePage || !destination) return s;
      const sources = sourcePage.elements.filter((el) => selected.has(el.id) && !el.locked);
      if (!sources.length) return s;
      const elementIds = new Map<string, string>();
      const groupIds = new Map<string, string>();
      for (const source of sources) {
        const copy = structuredClone(source);
        copy.id = uniqueId(s.doc, source.type);
        copy.x += 12;
        copy.y += 12;
        if (source.groupId) {
          if (!groupIds.has(source.groupId)) groupIds.set(source.groupId, uniqueGroupId(s.doc));
          copy.groupId = groupIds.get(source.groupId);
        }
        destination.elements.push(copy);
        elementIds.set(source.id, copy.id);
        copiedIds.push(copy.id);
      }
      // Preserve editable field links, so copied text/photos can stay in sync across pages.
      for (const field of s.fields) {
        const targets = field.targets.filter((target) => elementIds.has(target.elementId));
        for (const target of targets) {
          if (field.targets.length >= 20) break;
          field.targets.push({ ...target, elementId: elementIds.get(target.elementId)! });
        }
      }
      return s;
    });
    if (copiedIds.length) queueMicrotask(() => {
      store.getState().setPage(targetPage);
      store.getState().setSelection(copiedIds);
    });
  };

  /** Deletes every selected element and any field targets pointing at them. */
  const removeSelection = () => {
    const els = store.getState().doc.pages[page]!.elements;
    const ids = new Set(store.getState().selectedIds.filter((id) => {
      const el = els.find((item) => item.id === id);
      return el && !el.locked && (!el.groupId || !els.some((member) => member.groupId === el.groupId && member.locked));
    }));
    store.getState().apply((s) => {
      s.doc.pages[page]!.elements = s.doc.pages[page]!.elements.filter((e) => !ids.has(e.id));
      for (const f of s.fields) f.targets = f.targets.filter((t) => !ids.has(t.elementId));
      s.fields = s.fields.filter((f) => f.targets.length > 0);
      return s;
    });
    store.getState().setSelection([]);
  };

  /** Duplicates the selection (offset slightly); copied groups get new group ids. */
  const duplicateSelection = () => {
    const ids = store.getState().selectedIds;
    const copies: string[] = [];
    store.getState().apply((s) => {
      const els = s.doc.pages[page]!.elements;
      const groupMap = new Map<string, string>();
      for (const src of els.filter((e) => ids.includes(e.id))) {
        const copy = { ...structuredClone(src), id: uniqueId(s.doc, src.type), x: src.x + 12, y: src.y + 12 };
        if (src.groupId) {
          if (!groupMap.has(src.groupId)) groupMap.set(src.groupId, uniqueGroupId(s.doc));
          copy.groupId = groupMap.get(src.groupId);
        }
        els.push(copy);
        copies.push(copy.id);
      }
      return s;
    });
    store.getState().setSelection(copies);
  };

  // Keyboard: undo/redo, select all, group, delete, duplicate, nudge.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const st = store.getState();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        const all = st.doc.pages[st.page]!.elements;
        st.setSelection(all.filter((x) => !x.locked && (!x.groupId || !all.some((member) => member.groupId === x.groupId && member.locked))).map((x) => x.id));
        return;
      }
      if (st.selectedIds.length === 0) return;
      if (mod && e.key.toLowerCase() === "g") {
        e.preventDefault();
        if (e.shiftKey) ungroupSelection(store);
        else groupSelection(store);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeSelection();
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateSelection();
      } else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] ?? [0, 0];
        const current = st.doc.pages[st.page]!.elements;
        const ids = new Set(st.selectedIds.filter((id) => {
          const el = current.find((item) => item.id === id);
          return el && !el.locked && (!el.groupId || !current.some((member) => member.groupId === el.groupId && member.locked));
        }));
        st.apply((s) => {
          for (const el of s.doc.pages[st.page]!.elements) {
            if (ids.has(el.id)) {
              el.x += d[0]!;
              el.y += d[1]!;
            }
          }
          return s;
        }, "nudge-selection");
      } else if (e.key === "Escape") st.setSelection([]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- layerAction reads the store directly
  }, [store, page]);

  const elements = doc.pages[page]?.elements ?? [];
  const firstOtherPage = doc.pages.findIndex((_, index) => index !== page);
  const resolvedCopyTarget = copyTargetPage !== null && copyTargetPage !== page ? copyTargetPage : firstOtherPage;

  return (
    <BuilderEndpointsContext.Provider value={endpoints}>
    <div className="grid h-[calc(100svh-72px)] grid-rows-[auto_1fr] lg:h-[calc(100svh-5rem)]">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-background px-4 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <Link to={endpoints.backHref} className="text-sm text-muted-foreground hover:text-foreground">← {endpoints.backLabel}</Link>
          <span className="truncate font-medium">{data.template.title}</span>
          <span className="text-xs text-muted-foreground">{data.template.sizeLabel}</span>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Undo" disabled={!canUndo} onClick={() => store.getState().undo()}><Undo2 /></Button>
          <Button variant="ghost" size="icon" aria-label="Redo" disabled={!canRedo} onClick={() => store.getState().redo()}><Redo2 /></Button>
          <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.15, z / 1.25))}><ZoomOut /></Button>
          <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(4, z * 1.25))}><ZoomIn /></Button>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1 text-xs text-muted-foreground" aria-live="polite" title={saveState.message}>
            {saveState.kind === "saving" && <Loader2 className="size-3.5 animate-spin" />}
            {saveState.kind === "saved" && !dirty && <Check className="size-3.5" />}
            {dirty ? "Unsaved changes" : saveState.kind === "error" ? <span className="max-w-64 truncate text-destructive">{saveState.message}</span> : saveState.message ?? "Draft saved"}
          </span>
          <span className="text-xs text-muted-foreground">
            {published.version ? `Live: v${published.version}${published.pending ? " · draft changes" : ""}` : "Not published"}
          </span>
          <Button variant="secondary" size="sm" onClick={() => setPreviewOpen(true)}>Preview as customer</Button>
          <Button size="sm" loading={publishing} onClick={() => void publish()}>Publish</Button>
        </div>
      </div>

      <div className="grid min-h-0 grid-cols-[272px_1fr_320px]">
        {/* Left: add elements + layers + pages */}
        <aside className="grid content-start gap-5 overflow-y-auto border-r p-4">
          <div className="grid gap-2">
            <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Add</p>
            <div className="grid grid-cols-2 gap-2">
              {tools.map((t) => (
                <button key={t.label} type="button" onClick={t.add} className="flex flex-col items-center gap-1 rounded-md bg-secondary px-2 py-3 text-xs hover:bg-secondary-hover">
                  <t.icon className="size-4" aria-hidden /> {t.label}
                </button>
              ))}
            </div>
          </div>
          <ShapesDialog store={store} open={shapesOpen} onOpenChange={setShapesOpen} />
          <IconsDialog store={store} open={iconsOpen} onOpenChange={setIconsOpen} />
          <LayersPanel store={store} onAction={layerAction} onDeleteSelection={removeSelection} />
          {(doc.variantMode ?? (doc.pages.length > 1 ? "PAGES" : "SIZES")) === "SIZES" && <div className="grid gap-2 border-t pt-4">
            <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Design size</p>
            <select aria-label="Active design size" className="h-9 rounded-md border bg-background px-2 text-xs" value={activeSizeId} onChange={(event) => switchSize(event.target.value)}>
              <option value="primary">{data.template.sizeLabel} (main)</option>
              {sizeVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.label} ({variant.physical.width} × {variant.physical.height} {variant.physical.unit})</option>)}
            </select>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <select aria-label="New design size" className="h-9 min-w-0 rounded-md border bg-background px-2 text-xs" value={newVariantSize} onChange={(event) => setNewVariantSize(event.target.value)}>
                <option value="">Add another size…</option>
                {STANDARD_EXPORT_SIZES.filter((size) => size.unit === initialPrimary.physical.unit && !sizeVariants.some((variant) => variant.physical.width === size.width && variant.physical.height === size.height && variant.physical.unit === size.unit) && !(size.width === initialPrimary.physical.width && size.height === initialPrimary.physical.height && size.unit === initialPrimary.physical.unit)).map((size) => <option key={sizeVariantKey(size)} value={sizeVariantKey(size)}>{size.label} ({size.width} × {size.height} {size.unit})</option>)}
              </select>
              <Button type="button" size="sm" disabled={!newVariantSize || sizeVariants.length >= 20} onClick={addSizeVariant}><Plus className="size-3.5" /> Add</Button>
            </div>
            {activeSizeId !== "primary" && <button type="button" className="justify-self-start text-xs text-destructive underline" onClick={() => {
              if (!confirm(`Remove the ${sizeVariants.find((item) => item.id === activeSizeId)?.label ?? ""} size variant?`)) return;
              const removed = sizeVariants.find((item) => item.id === activeSizeId);
              switchSize("primary");
              setSizeVariants((items) => items.filter((item) => item.id !== activeSizeId));
              if (removed) setAccess((current) => ({ ...current, availableSizes: current.availableSizes.filter((item) => !(item.width === removed.physical.width && item.height === removed.physical.height && item.unit === removed.physical.unit)) }));
            }}>Remove this size</button>}
            <p className="text-xs text-muted-foreground">Each size has its own layout. Customer fields are shared; keep matching field layers when rearranging a variant.</p>
          </div>}
          <div className="grid gap-2">
            <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Pages</p>
            <div className="flex flex-wrap gap-1">
              {doc.pages.map((p, i) => (
                <button key={p.id} type="button" onClick={() => store.getState().setPage(i)} className={cn("h-8 min-w-8 rounded px-2 text-xs", i === page ? "bg-ink text-ink-foreground" : "bg-secondary")}>{i + 1}</button>
              ))}
              {(doc.variantMode ?? (doc.pages.length > 1 ? "PAGES" : "SIZES")) === "PAGES" && <button
                type="button"
                aria-label="Add page"
                className="h-8 rounded bg-secondary px-2 text-xs"
                onClick={() =>
                  store.getState().apply((s) => {
                    const ids = new Set(s.doc.pages.map((p) => p.id));
                    let n = s.doc.pages.length + 1;
                    while (ids.has(`page-${n}`)) n++;
                    s.doc.pages.push({ id: `page-${n}`, background: "#ffffff", elements: [], sections: [] });
                    queueMicrotask(() => store.getState().setPage(s.doc.pages.length - 1));
                    return s;
                  })
                }
              >
                <Plus className="size-3.5" />
              </button>}
            </div>
            {doc.pages.length > 1 && selectedIds.length > 0 && <div className="grid grid-cols-[1fr_auto] gap-2">
              <select aria-label="Copy selected layers to page" className="h-8 min-w-0 rounded-md border bg-background px-2 text-xs" value={resolvedCopyTarget} onChange={(event) => setCopyTargetPage(Number(event.target.value))}>
                {doc.pages.map((p, index) => index !== page && <option key={p.id} value={index}>Copy selection to page {index + 1}</option>)}
              </select>
              <Button type="button" size="sm" variant="secondary" onClick={() => copySelectionToPage(resolvedCopyTarget)}><Copy className="size-3.5" /> Copy</Button>
            </div>}
            {(doc.variantMode ?? (doc.pages.length > 1 ? "PAGES" : "SIZES")) === "PAGES" && <button
              type="button"
              className="justify-self-start text-xs underline"
              onClick={() =>
                store.getState().apply((s) => {
                  // Copy this page (new element/group ids). Editable fields aren't copied: set them per page.
                  const src = s.doc.pages[page]!;
                  const pageIds = new Set(s.doc.pages.map((p) => p.id));
                  let n = s.doc.pages.length + 1;
                  while (pageIds.has(`page-${n}`)) n++;
                  const groupMap = new Map<string, string>();
                  const elementMap = new Map<string, string>();
                  const copy = { ...structuredClone(src), id: `page-${n}`, elements: [] as typeof src.elements, sections: [] as typeof src.sections };
                  s.doc.pages.splice(page + 1, 0, copy);
                  for (const el of src.elements) {
                    const c = { ...structuredClone(el), id: uniqueId(s.doc, el.type) };
                    elementMap.set(el.id, c.id);
                    if (el.groupId) {
                      if (!groupMap.has(el.groupId)) groupMap.set(el.groupId, uniqueGroupId(s.doc));
                      c.groupId = groupMap.get(el.groupId);
                    }
                    copy.elements.push(c);
                  }
                  copy.sections = (src.sections ?? []).map((section) => ({ ...structuredClone(section), id: `section-${uniqueId(s.doc, "section")}`, elementIds: section.elementIds.map((id) => elementMap.get(id)).filter((id): id is string => !!id), textElementIds: section.textElementIds.map((id) => elementMap.get(id)).filter((id): id is string => !!id) }));
                  queueMicrotask(() => store.getState().setPage(page + 1));
                  return s;
                })
              }
            >
              Duplicate this page
            </button>}
            {(doc.variantMode ?? (doc.pages.length > 1 ? "PAGES" : "SIZES")) === "PAGES" && doc.pages.length > 1 && (
              <button
                type="button"
                className="justify-self-start text-xs text-destructive underline"
                onClick={() =>
                  confirm(`Delete page ${page + 1} and everything on it?`) &&
                  store.getState().apply((s) => {
                    const removed = new Set(s.doc.pages[page]!.elements.map((e) => e.id));
                    s.doc.pages.splice(page, 1);
                    for (const f of s.fields) f.targets = f.targets.filter((t) => !removed.has(t.elementId));
                    s.fields = s.fields.filter((f) => f.targets.length > 0);
                    queueMicrotask(() => store.getState().setPage(Math.max(0, page - 1)));
                    return s;
                  })
                }
              >
                Delete this page
              </button>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Shift-click or drag a box to select several · Ctrl+A all · Ctrl+G group / Ctrl+Shift+G ungroup · double-click inside a group · corners resize (Shift keeps proportions) · Alt disables snapping · arrows nudge · Del deletes · Ctrl+D duplicates · Ctrl+Z undo
          </p>
        </aside>

        {/* Canvas */}
        <div className="flex min-h-0 items-start justify-center overflow-auto bg-surface p-10" onPointerDown={(e) => e.target === e.currentTarget && store.getState().select(null)}>
          <BuilderCanvas store={store} zoom={zoom} />
        </div>

        {/* Right: properties / editable fields */}
        <aside className="grid min-h-0 grid-rows-[auto_1fr] border-l">
          <div className="flex border-b">
            {(["design", "fields", ...(endpoints === STAFF_BUILDER ? ["settings" as const] : [])] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={cn("flex-1 py-2.5 text-sm", tab === t ? "border-b-2 border-ink font-medium" : "text-muted-foreground")}>
                {t === "design" ? "Design" : t === "fields" ? "Customer can edit" : "Settings"}
              </button>
            ))}
          </div>
          <div className="overflow-y-auto p-4">
            {tab === "design" ? <PropertiesPanel store={store} templateTitle={data.template.title} /> : tab === "fields" ? <FieldsPanel store={store} /> : (
              <div className="grid content-start gap-5">
                <div><h2 className="font-medium">Template access</h2><p className="mt-1 text-xs text-muted-foreground">Choose who can find and download this template.</p></div>
                <label className="grid gap-1.5 text-sm"><span className="font-medium">Visibility</span><select className="h-10 rounded-lg border bg-background px-3" value={access.visibility} onChange={(e) => setAccess((s) => ({ ...s, visibility: e.target.value }))}><option value="PUBLIC">Public — listed in the marketplace</option><option value="PRIVATE">Private — invite people by email</option></select></label>
                {access.visibility === "PRIVATE" && <div className="grid gap-2 rounded-lg bg-surface p-3"><p className="text-xs text-muted-foreground">Private templates are hidden from the marketplace. Invitees need to sign in with the email you add.</p><div className="flex gap-2"><input className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm" type="email" placeholder="person@example.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} /><Button variant="outline" disabled={!inviteEmail.includes("@")} onClick={() => void inviteToTemplate()}>Invite</Button></div><ul className="grid gap-1">{shares.filter((s) => !s.revokedAt).map((s) => <li key={s.id} className="flex items-center justify-between rounded-md border bg-background px-3 py-2 text-xs"><span>{s.email} · {s.permission === "USE" ? "can use" : "view only"}</span><button type="button" className="text-xs text-destructive" onClick={() => void revokeInvite(s.id)}>Remove</button></li>)}{shares.filter((s) => !s.revokedAt).length === 0 && <li className="text-xs text-muted-foreground">No invited people yet.</li>}</ul></div>}
                <label className="grid gap-1.5 text-sm"><span className="font-medium">Access type</span><select className="h-10 rounded-lg border bg-background px-3" value={access.tier} onChange={(e) => setAccess((s) => ({ ...s, tier: e.target.value as "FREE" | "PREMIUM" }))}><option value="FREE">Free</option><option value="PREMIUM">Premium</option></select></label>
                {access.tier === "PREMIUM" ? <div className="grid gap-3"><label className="grid gap-1.5 text-sm"><span className="font-medium">Price (KES)</span><input className="h-10 rounded-lg border bg-background px-3" type="number" min="1" step="1" value={access.priceKes} onChange={(e) => setAccess((s) => ({ ...s, priceKes: Number(e.target.value) }))} /></label><label className="grid gap-1.5 text-sm"><span className="font-medium">Access period (days)</span><input className="h-10 rounded-lg border bg-background px-3" type="number" min="1" max="3650" value={access.accessDays} onChange={(e) => setAccess((s) => ({ ...s, accessDays: Number(e.target.value) }))} /></label></div> : access.visibility === "PUBLIC" ? <div className="grid gap-2"><label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={access.allowGuestDownload} onChange={(e) => setAccess((s) => ({ ...s, allowGuestDownload: e.target.checked }))} /><span className="font-medium">Allow download without registration</span></label><p className="pl-5 text-xs text-muted-foreground">Visitors can always edit free templates without signing in. Turn this on to allow guest downloads; otherwise, visitors sign in to download.</p></div> : <p className="rounded-lg bg-surface p-3 text-xs text-muted-foreground">Private templates require invitees to sign in to edit and download.</p>}
                <section className="grid gap-2 border-t pt-4">
                  <div><h3 className="text-sm font-medium">Available download formats</h3><p className="mt-1 text-xs text-muted-foreground">Customers can select one or more of these when downloading.</p></div>
                  <div className="grid gap-2">
                    {EXPORT_FORMATS.filter((format) => doc.physical.unit === "mm" || !format.id.startsWith("PDF")).map((format) => (
                      <label key={format.id} className="flex items-start gap-2 rounded-md border bg-background px-3 py-2.5 text-sm">
                        <input className="mt-1" type="checkbox" checked={access.availableFormats.includes(format.id)} disabled={access.availableFormats.includes(format.id) && access.availableFormats.length <= 1} onChange={(e) => setAccess((s) => ({ ...s, availableFormats: e.target.checked ? [...s.availableFormats, format.id] : s.availableFormats.filter((item) => item !== format.id) }))} />
                        <span><span className="block font-medium">{format.label}</span><span className="block text-xs text-muted-foreground">{format.hint}</span></span>
                      </label>
                    ))}
                  </div>
                </section>
                {(doc.variantMode ?? (doc.pages.length > 1 ? "PAGES" : "SIZES")) === "SIZES" ? (sizeVariants.length > 0 ? <section className="grid gap-2 border-t pt-4">
                  <div><h3 className="text-sm font-medium">Download size choices</h3><p className="mt-1 text-xs text-muted-foreground">Customers choose one of these layouts when downloading. Add and edit layouts from the Design panel.</p></div>
                  {[{ label: data.template.sizeLabel, ...initialPrimary.physical }, ...sizeVariants.map((variant) => ({ label: variant.label, ...variant.physical }))].map((size) => <div key={`${size.label}-${size.width}-${size.height}-${size.unit}`} className="rounded-md border bg-background px-3 py-2 text-sm">{size.label} <span className="text-xs text-muted-foreground">({size.width} × {size.height} {size.unit})</span></div>)}
                </section> : <section className="grid gap-2 border-t pt-4">
                  <div><h3 className="text-sm font-medium">Available sizes</h3><p className="mt-1 text-xs text-muted-foreground">Customers can choose a size. The first selected size is the default.</p></div>
                  <div className="grid gap-2">
                    {availableSizeChoices.map((size) => {
                      const selected = access.availableSizes.some((item) => sameSize(item, size));
                      const disabled = selected && access.availableSizes.length <= 1;
                      return <label key={`${size.label}-${size.width}-${size.height}-${size.unit}`} className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
                        <input type="checkbox" checked={selected} disabled={disabled} onChange={(e) => setAccess((s) => ({ ...s, availableSizes: e.target.checked ? [...s.availableSizes, size] : s.availableSizes.filter((item) => !sameSize(item, size)) }))} />
                        <span>{size.label} <span className="text-xs text-muted-foreground">({size.width} × {size.height} {size.unit})</span></span>
                      </label>;
                    })}
                  </div>
                </section>) : <p className="rounded-md border bg-surface p-3 text-xs text-muted-foreground">This multi-page template uses one size: {data.template.sizeLabel} ({initialPrimary.physical.width} × {initialPrimary.physical.height} {initialPrimary.physical.unit}).</p>}
                {accessMessage && <p className="text-xs text-muted-foreground" role="status">{accessMessage}</p>}
                <Button className="w-full" loading={accessSaving} onClick={() => void saveAccess()}>Save settings</Button>
              </div>
            )}
            {problems.length > 0 && (
              <div className="mt-4 grid gap-1 rounded-md border border-destructive/40 p-3 text-xs text-destructive">
                <p className="font-medium">Fix before publishing:</p>
                {problems.map((p) => <p key={p}>{p}</p>)}
              </div>
            )}
          </div>
        </aside>
      </div>

      <AssetPicker
        open={imagePickerOpen}
        onOpenChange={setImagePickerOpen}
        onPick={(a) => {
          // Place the image at 40% of the page width, centred, keeping its proportions.
          const w = Math.round(W * 0.4);
          const h = Math.round((w * a.height) / a.width);
          addElement((id) => ({ id, type: "image", x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), width: w, height: h, src: a.url, fit: "contain" }), "image");
        }}
      />
      <CustomerPreview open={previewOpen} onOpenChange={setPreviewOpen} snapshot={syncDefaults({ doc, fields: store.getState().fields })} />
    </div>
    </BuilderEndpointsContext.Provider>
  );
}
