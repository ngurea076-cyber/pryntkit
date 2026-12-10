import type { DesignElement } from "@pryntkit/design-schema";
import { cn } from "@pryntkit/ui/lib/utils";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Folder, Lock, Trash2, Unlock, Ungroup } from "lucide-react";
import { useState } from "react";
import { useStore } from "zustand";
import { ungroupSelection } from "./align-panel";
import type { BuilderStore } from "./builder-store";

export type LayerAction = "up" | "down" | "delete" | "duplicate" | "duplicate-group" | "toggle" | "lock";

type Row = { kind: "element"; el: DesignElement; i: number } | { kind: "group"; groupId: string; members: { el: DesignElement; i: number }[] };

/** Top-first layer rows; each group becomes one folder row holding its members (at its topmost member). */
export function layerRows(elements: DesignElement[]): Row[] {
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i]!;
    if (!el.groupId) rows.push({ kind: "element", el, i });
    else if (!seen.has(el.groupId)) {
      seen.add(el.groupId);
      const members = elements.flatMap((e, j) => (e.groupId === el.groupId ? [{ el: e, i: j }] : [])).reverse();
      rows.push({ kind: "group", groupId: el.groupId, members });
    }
  }
  return rows;
}

const label = (el: DesignElement) => (el.type === "text" ? `“${el.text.slice(0, 18)}”` : el.type === "calendar" && el.date ? `Calendar ${el.date}` : el.id);
const iconBtn = "rounded p-0.5 disabled:opacity-30";

export function LayersPanel({
  store,
  onAction,
  onDeleteSelection,
}: {
  store: BuilderStore;
  onAction: (id: string, action: LayerAction) => void;
  onDeleteSelection: () => void;
}) {
  const doc = useStore(store, (s) => s.doc);
  const page = useStore(store, (s) => s.page);
  const selectedIds = useStore(store, (s) => s.selectedIds);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const elements = doc.pages[page]?.elements ?? [];
  const interactionLocked = (el: DesignElement) => el.locked === true || (!!el.groupId && elements.some((member) => member.groupId === el.groupId && member.locked));

  const pick = (ids: string[], additive: boolean) => {
    const st = store.getState();
    if (!additive) return st.setSelection(ids);
    const all = ids.every((id) => st.selectedIds.includes(id));
    st.setSelection(all ? st.selectedIds.filter((id) => !ids.includes(id)) : [...new Set([...st.selectedIds, ...ids])]);
  };

  /** Moves a whole group one step up/down the stack by hopping the neighbouring layer across it. */
  const moveGroup = (groupId: string, dir: "up" | "down") =>
    store.getState().apply((s) => {
      const els = s.doc.pages[page]!.elements;
      const first = els.findIndex((e) => e.groupId === groupId);
      const last = els.findLastIndex((e) => e.groupId === groupId);
      if (dir === "up") {
        const j = els.findIndex((e, k) => k > last && e.groupId !== groupId);
        if (j < 0) return s;
        const [n] = els.splice(j, 1);
        els.splice(first, 0, n!);
      } else {
        const j = els.findLastIndex((e, k) => k < first && e.groupId !== groupId);
        if (j < 0) return s;
        const [n] = els.splice(j, 1);
        els.splice(last, 0, n!);
      }
      return s;
    });

  const toggleGroup = (groupId: string, hide: boolean) =>
    store.getState().apply((s) => {
      s.doc.pages[page]!.elements = s.doc.pages[page]!.elements.map((e) => (e.groupId === groupId ? { ...e, visible: hide ? false : undefined } : e));
      return s;
    });

  const elementRow = (el: DesignElement, i: number) => (
    <li
      key={el.id}
      className={cn("group flex items-center gap-1 rounded px-2 py-1 text-xs", selectedIds.includes(el.id) ? "bg-ink text-ink-foreground" : "hover:bg-secondary")}
    >
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-1 truncate text-left"
        title="Click to select · Shift-click to add to the selection"
        onClick={(e) => { if (!interactionLocked(el)) pick([el.id], e.shiftKey); }}
      >
        <span className="truncate">{label(el)}</span>
      </button>
      <button type="button" className={iconBtn} aria-label={el.visible === false ? "Show" : "Hide"} onClick={() => onAction(el.id, "toggle")}>
        {el.visible === false ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5 opacity-50 group-hover:opacity-100" />}
      </button>
      <button type="button" className={iconBtn} aria-label={el.locked ? "Unlock layer" : "Lock layer"} title={el.locked ? "Unlock layer" : "Lock layer"} onClick={() => onAction(el.id, "lock")}>
        {el.locked ? <Lock className="size-3.5 text-primary" /> : <Unlock className="size-3.5 opacity-50 group-hover:opacity-100" />}
      </button>
      <button type="button" className={iconBtn} aria-label="Bring forward" disabled={interactionLocked(el) || i === elements.length - 1} onClick={() => onAction(el.id, "up")}><ArrowUp className="size-3.5" /></button>
      <button type="button" className={iconBtn} aria-label="Send backward" disabled={interactionLocked(el) || i === 0} onClick={() => onAction(el.id, "down")}><ArrowDown className="size-3.5" /></button>
      <button type="button" className={iconBtn} aria-label="Duplicate" disabled={interactionLocked(el)} onClick={() => onAction(el.id, "duplicate")}><Copy className="size-3.5" /></button>
      <button type="button" className={iconBtn} aria-label="Delete" disabled={interactionLocked(el)} onClick={() => onAction(el.id, "delete")}><Trash2 className="size-3.5" /></button>
    </li>
  );

  return (
    <div className="grid gap-2">
      <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Layers (top first)</p>
      {elements.length === 0 && <p className="text-xs text-muted-foreground">Empty page. Add something above.</p>}
      <ul className="grid gap-1" aria-label="Layers">
        {layerRows(elements).map((row) => {
          if (row.kind === "element") return elementRow(row.el, row.i);
          const ids = row.members.map((m) => m.el.id);
          const open = !collapsed.has(row.groupId);
          const allSelected = ids.every((id) => selectedIds.includes(id));
          const hidden = row.members.every((m) => m.el.visible === false);
          const hasLockedMembers = row.members.some((m) => m.el.locked === true);
          const top = Math.max(...row.members.map((m) => m.i));
          const bottom = Math.min(...row.members.map((m) => m.i));
          return (
            <li key={row.groupId} className="grid gap-1" aria-label={`Group ${row.groupId}`}>
              <div className={cn("group flex items-center gap-1 rounded px-1 py-1 text-xs", allSelected ? "bg-ink text-ink-foreground" : "hover:bg-secondary")}>
                <button
                  type="button"
                  className={iconBtn}
                  aria-label={open ? "Collapse group" : "Expand group"}
                  aria-expanded={open}
                  onClick={() => setCollapsed((c) => {
                    const n = new Set(c);
                    if (open) n.add(row.groupId);
                    else n.delete(row.groupId);
                    return n;
                  })}
                >
                  {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                </button>
                <button type="button" className="flex min-w-0 flex-1 items-center gap-1 truncate text-left font-medium" title="Click to select the group" onClick={(e) => { if (!hasLockedMembers) pick(ids, e.shiftKey); }}>
                  <Folder className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">Group {row.groupId.replace("group-", "")}</span>
                  <span className="opacity-60">({ids.length})</span>
                </button>
                <button type="button" className={iconBtn} aria-label={hidden ? "Show group" : "Hide group"} onClick={() => toggleGroup(row.groupId, !hidden)}>
                  {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5 opacity-50 group-hover:opacity-100" />}
                </button>
                <button type="button" className={iconBtn} aria-label={hasLockedMembers ? "Unlock section" : "Lock section"} title={hasLockedMembers ? "Unlock section" : "Lock section"} onClick={() => {
                  store.getState().apply((s) => {
                    s.doc.pages[page]!.elements = s.doc.pages[page]!.elements.map((e) => e.groupId === row.groupId ? { ...e, locked: !hasLockedMembers || undefined } : e);
                    return s;
                  });
                  if (!hasLockedMembers && selectedIds.some((id) => ids.includes(id))) store.getState().setSelection([]);
                }}>
                  {hasLockedMembers ? <Lock className="size-3.5 text-primary" /> : <Unlock className="size-3.5 opacity-50 group-hover:opacity-100" />}
                </button>
                <button type="button" className={iconBtn} aria-label="Bring group forward" disabled={hasLockedMembers || top === elements.length - 1} onClick={() => moveGroup(row.groupId, "up")}><ArrowUp className="size-3.5" /></button>
                <button type="button" className={iconBtn} aria-label="Send group backward" disabled={hasLockedMembers || bottom === 0} onClick={() => moveGroup(row.groupId, "down")}><ArrowDown className="size-3.5" /></button>
                <button type="button" className={iconBtn} aria-label={`Duplicate ${row.groupId}`} title="Duplicate group" disabled={hasLockedMembers} onClick={() => onAction(ids[0]!, "duplicate-group")}><Copy className="size-3.5" /></button>
                <button type="button" className={iconBtn} aria-label={`Ungroup ${row.groupId}`} title="Ungroup" disabled={hasLockedMembers} onClick={() => { store.getState().setSelection(ids); ungroupSelection(store); }}><Ungroup className="size-3.5" /></button>
                <button type="button" className={iconBtn} aria-label={`Delete ${row.groupId}`} title="Delete group" disabled={hasLockedMembers} onClick={() => { store.getState().setSelection(ids); onDeleteSelection(); }}><Trash2 className="size-3.5" /></button>
              </div>
              {open && <ul className="ml-2 grid gap-1 border-l border-accent/40 pl-1">{row.members.map((m) => elementRow(m.el, m.i))}</ul>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
