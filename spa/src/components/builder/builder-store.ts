import type { DesignDocument, DesignElement, TemplateField } from "@pryntkit/design-schema";
import { createStore } from "zustand/vanilla";
import { syncLinkedColor } from "./color-links";

const COLOR_KEYS = new Set(["color", "fill", "stroke", "foreground", "markerColor", "frameStroke"]);

export interface Snapshot {
  doc: DesignDocument;
  fields: TemplateField[];
}

export interface BuilderState extends Snapshot {
  page: number;
  /** Layer selections are scoped to their page and restored when switching back. */
  pageSelections: Record<string, string[]>;
  /** All selected element ids (multi-select, groups). */
  selectedIds: string[];
  /** The single selected element, or null when nothing or several are selected. */
  selectedId: string | null;
  past: Snapshot[];
  future: Snapshot[];
  dirty: boolean;
  /** Bumped on every change; the autosave compares it with the last saved revision. */
  revision: number;
  /** Temporary look shown on the canvas while hovering a choice (e.g. a frame shape); never saved. */
  preview: { id: string; patch: Partial<DesignElement> } | null;
  setPreview: (preview: BuilderState["preview"]) => void;

  select: (id: string | null) => void;
  setSelection: (ids: string[]) => void;
  setPage: (page: number) => void;
  /** Applies an edit. `group` coalesces rapid edits (dragging, typing) into one undo step. */
  apply: (fn: (s: Snapshot) => Snapshot, group?: string) => void;
  updateElement: (id: string, patch: Partial<DesignElement>, group?: string) => void;
  undo: () => void;
  redo: () => void;
  markSaved: (revision: number) => void;
}

const HISTORY = 100;
const GROUP_MS = 700;

export function createBuilderStore(initial: Snapshot) {
  let lastGroup: { key: string; at: number } | null = null;
  return createStore<BuilderState>()((set, get) => ({
    ...initial,
    page: 0,
    pageSelections: { [initial.doc.pages[0]?.id ?? "0"]: [] },
    selectedIds: [],
    selectedId: null,
    past: [],
    future: [],
    dirty: false,
    revision: 0,
    preview: null,
    setPreview: (preview) => set({ preview }),

    select: (id) => {
      const state = get();
      const ids = id ? [id] : [];
      const pageId = state.doc.pages[state.page]?.id ?? String(state.page);
      set({ selectedIds: ids, selectedId: id, pageSelections: { ...state.pageSelections, [pageId]: ids } });
    },
    setSelection: (ids) => {
      const state = get();
      const pageId = state.doc.pages[state.page]?.id ?? String(state.page);
      set({ selectedIds: ids, selectedId: ids.length === 1 ? ids[0]! : null, pageSelections: { ...state.pageSelections, [pageId]: ids } });
    },
    setPage: (page) => {
      const state = get();
      const currentPageId = state.doc.pages[state.page]?.id ?? String(state.page);
      const nextPageId = state.doc.pages[page]?.id ?? String(page);
      const pageSelections = { ...state.pageSelections, [currentPageId]: state.selectedIds };
      const selectedIds = (pageSelections[nextPageId] ?? []).filter((id) => state.doc.pages[page]?.elements.some((element) => element.id === id));
      set({ page, selectedIds, selectedId: selectedIds.length === 1 ? selectedIds[0]! : null, pageSelections: { ...pageSelections, [nextPageId]: selectedIds } });
    },

    apply: (fn, group) => {
      const { doc, fields, past, revision } = get();
      const next = fn({ doc: structuredClone(doc), fields: structuredClone(fields) });
      const now = Date.now();
      const merge = group && lastGroup?.key === group && now - lastGroup.at < GROUP_MS;
      lastGroup = group ? { key: group, at: now } : null;
      set({
        doc: next.doc,
        fields: next.fields,
        past: merge ? past : [...past, { doc, fields }].slice(-HISTORY),
        future: [],
        dirty: true,
        revision: revision + 1,
      });
    },

    updateElement: (id, patch, group) =>
      get().apply((s) => {
        for (const p of s.doc.pages) {
          const i = p.elements.findIndex((e) => e.id === id);
          if (i >= 0) p.elements[i] = { ...p.elements[i], ...patch } as DesignElement;
        }
        // Linked colours follow the element that was just recoloured.
        if (Object.keys(patch).some((k) => COLOR_KEYS.has(k))) syncLinkedColor(s.doc, id);
        return s;
      }, group ?? `el:${id}:${Object.keys(patch).join(",")}`),

    undo: () => {
      const { past, doc, fields, future, revision } = get();
      const prev = past.at(-1);
      if (!prev) return;
      lastGroup = null;
      set({ ...prev, past: past.slice(0, -1), future: [{ doc, fields }, ...future], dirty: true, revision: revision + 1 });
    },

    redo: () => {
      const { past, doc, fields, future, revision } = get();
      const next = future[0];
      if (!next) return;
      lastGroup = null;
      set({ ...next, past: [...past, { doc, fields }], future: future.slice(1), dirty: true, revision: revision + 1 });
    },

    markSaved: (rev) => set({ dirty: get().revision !== rev }),
  }));
}

export type BuilderStore = ReturnType<typeof createBuilderStore>;

export function uniqueId(doc: DesignDocument, prefix: string): string {
  const taken = new Set(doc.pages.flatMap((p) => p.elements.map((e) => e.id)));
  for (let i = 1; ; i++) {
    const id = `${prefix}-${i}`;
    if (!taken.has(id)) return id;
  }
}

export function uniqueFieldKey(fields: TemplateField[], base: string): string {
  const clean = base.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "").slice(0, 30) || "field";
  const taken = new Set(fields.map((f) => f.key));
  if (!taken.has(clean)) return clean;
  for (let i = 2; ; i++) if (!taken.has(`${clean}_${i}`)) return `${clean}_${i}`;
}

export function uniqueGroupId(doc: DesignDocument): string {
  const taken = new Set(doc.pages.flatMap((p) => p.elements.map((e) => e.groupId).filter(Boolean)));
  for (let i = 1; ; i++) if (!taken.has(`group-${i}`)) return `group-${i}`;
}
