import type { FieldValues } from "@pryntkit/design-schema";
import { createStore } from "zustand/vanilla";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error" | "conflict" | "invalid";

export interface EditorState {
  values: FieldValues;
  title: string;
  revision: number;
  status: SaveStatus;
  serverErrors: Record<string, string>;
  message: string | null;
  past: FieldValues[];
  future: FieldValues[];
  /** Field key and time of the last edit, used to group keystrokes into one undo step. */
  lastEdit: { key: string; at: number } | null;
  page: number;

  setValue: (key: string, value: string) => void;
  setTitle: (title: string) => void;
  undo: () => void;
  redo: () => void;
  /** Puts every field back to the given values (the template defaults). */
  resetValues: (values: FieldValues) => void;
  replaceValues: (values: FieldValues, revision: number) => void;
  setPage: (page: number) => void;
  markSaving: () => void;
  markSaved: (revision: number, savedValues: FieldValues, savedTitle: string) => void;
  markFailed: (status: Extract<SaveStatus, "error" | "conflict" | "invalid">, message: string, errors?: Record<string, string>) => void;
}

const HISTORY_LIMIT = 100;
const GROUP_MS = 800;

export function createEditorStore(initial: { values: FieldValues; title: string; revision: number }) {
  return createStore<EditorState>()((set, get) => ({
    values: initial.values,
    title: initial.title,
    revision: initial.revision,
    status: "saved",
    serverErrors: {},
    message: null,
    past: [],
    future: [],
    lastEdit: null,
    page: 0,

    setValue: (key, value) => {
      const { values, past, lastEdit } = get();
      if (values[key] === value) return;
      const now = Date.now();
      const grouped = lastEdit?.key === key && now - lastEdit.at < GROUP_MS;
      set({
        values: { ...values, [key]: value },
        past: grouped ? past : [...past, values].slice(-HISTORY_LIMIT),
        future: [],
        lastEdit: { key, at: now },
        status: get().status === "conflict" ? "conflict" : "unsaved",
        serverErrors: { ...get().serverErrors, [key]: "" },
      });
    },

    setTitle: (title) => set({ title, status: get().status === "conflict" ? "conflict" : "unsaved" }),

    undo: () => {
      const { past, values, future } = get();
      const previous = past.at(-1);
      if (!previous) return;
      set({ values: previous, past: past.slice(0, -1), future: [values, ...future], lastEdit: null, status: "unsaved" });
    },

    redo: () => {
      const { past, values, future } = get();
      const next = future[0];
      if (!next) return;
      set({ values: next, past: [...past, values], future: future.slice(1), lastEdit: null, status: "unsaved" });
    },

    resetValues: (values) => {
      const current = get().values;
      if (JSON.stringify(current) === JSON.stringify(values)) return;
      // Kept in history, so Ctrl+Z still brings the customer's text back.
      set({ values, past: [...get().past, current].slice(-HISTORY_LIMIT), future: [], lastEdit: null, status: "unsaved", serverErrors: {} });
    },

    replaceValues: (values, revision) =>
      set({ values, revision, past: [], future: [], lastEdit: null, status: "saved", serverErrors: {}, message: null }),

    setPage: (page) => set({ page }),

    markSaving: () => set({ status: "saving", message: null }),

    markSaved: (revision, savedValues, savedTitle) => {
      const { values, title } = get();
      // Edits made while the request was in flight still need saving.
      const changed = JSON.stringify(values) !== JSON.stringify(savedValues) || title !== savedTitle;
      set({ revision, status: changed ? "unsaved" : "saved", serverErrors: {}, message: null });
    },

    markFailed: (status, message, errors) => set({ status, message, serverErrors: errors ?? {} }),
  }));
}

export type EditorStore = ReturnType<typeof createEditorStore>;
