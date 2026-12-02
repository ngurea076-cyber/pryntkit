"use client";

import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Group,
  Ungroup,
} from "lucide-react";
import { useState } from "react";
import { useStore } from "zustand";
import { align, type AlignMode, distribute, units } from "./align";
import { type BuilderStore, uniqueGroupId } from "./builder-store";

const ALIGN_BUTTONS: { mode: AlignMode; label: string; icon: typeof AlignStartVertical }[] = [
  { mode: "left", label: "Align left", icon: AlignStartVertical },
  { mode: "center", label: "Align centre", icon: AlignCenterVertical },
  { mode: "right", label: "Align right", icon: AlignEndVertical },
  { mode: "top", label: "Align top", icon: AlignStartHorizontal },
  { mode: "middle", label: "Align middle", icon: AlignCenterHorizontal },
  { mode: "bottom", label: "Align bottom", icon: AlignEndHorizontal },
];

export function groupSelection(store: BuilderStore) {
  const { selectedIds, page } = store.getState();
  if (selectedIds.length < 2) return;
  store.getState().apply((s) => {
    const gid = uniqueGroupId(s.doc);
    const els = s.doc.pages[page]!.elements;
    for (const el of els) if (selectedIds.includes(el.id)) el.groupId = gid;
    // Stack the members together (at the topmost member's position) so the group is one block in Layers.
    const members = els.filter((e) => e.groupId === gid);
    const others = els.filter((e) => e.groupId !== gid);
    const top = els.findLastIndex((e) => e.groupId === gid);
    const below = els.slice(0, top).filter((e) => e.groupId !== gid).length;
    s.doc.pages[page]!.elements = [...others.slice(0, below), ...members, ...others.slice(below)];
    return s;
  });
}

export function ungroupSelection(store: BuilderStore) {
  const { selectedIds, page, doc } = store.getState();
  const groups = new Set(doc.pages[page]!.elements.filter((e) => selectedIds.includes(e.id) && e.groupId).map((e) => e.groupId));
  if (!groups.size) return;
  store.getState().apply((s) => {
    for (const el of s.doc.pages[page]!.elements) if (el.groupId && groups.has(el.groupId)) delete el.groupId;
    return s;
  });
}

/** Alignment, distribution and grouping for the current selection. */
export function AlignPanel({ store }: { store: BuilderStore }) {
  const doc = useStore(store, (s) => s.doc);
  const page = useStore(store, (s) => s.page);
  const selectedIds = useStore(store, (s) => s.selectedIds);
  const [reference, setReference] = useState<"selection" | "page">("selection");
  const elements = doc.pages[page]?.elements ?? [];
  if (selectedIds.length === 0) return null;

  const unitCount = units(elements, selectedIds).length;
  const effective = unitCount < 2 ? "page" : reference;
  const grouped = elements.some((e) => selectedIds.includes(e.id) && e.groupId);
  const allOneGroup = unitCount === 1 && selectedIds.length > 1;

  const applyMoves = (moves: Map<string, { x: number; y: number }>) =>
    store.getState().apply((s) => {
      for (const el of s.doc.pages[page]!.elements) {
        const m = moves.get(el.id);
        if (m) {
          el.x = m.x;
          el.y = m.y;
        }
      }
      return s;
    });

  return (
    <div className="grid gap-3 border-b pb-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">
          {selectedIds.length === 1 ? "Arrange" : allOneGroup ? `Group (${selectedIds.length} items)` : `${selectedIds.length} items selected`}
        </p>
        {unitCount >= 2 && (
          <div className="flex rounded-md bg-secondary p-0.5 text-xs" role="radiogroup" aria-label="Align relative to">
            {(["selection", "page"] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={reference === r}
                onClick={() => setReference(r)}
                className={cn("rounded px-2 py-1", reference === r && "bg-background shadow-sm")}
              >
                {r === "selection" ? "To selection" : "To page"}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">
        Aligns {effective === "page" ? (unitCount < 2 ? (grouped ? "the group" : "the element") : "each item") + " to the page" : "items to each other"}
        {grouped ? " · groups move as one" : ""}
      </p>
      <div className="flex flex-wrap gap-1">
        {ALIGN_BUTTONS.map((b) => (
          <Button
            key={b.mode}
            type="button"
            size="icon"
            variant="secondary"
            className="size-8"
            title={b.label}
            aria-label={`${b.label} (${effective === "page" ? "to page" : "to selection"})`}
            onClick={() => applyMoves(align(elements, selectedIds, b.mode, effective, doc.canvas))}
          >
            <b.icon />
          </Button>
        ))}
        {unitCount >= 3 && (
          <>
            <Button type="button" size="icon" variant="secondary" className="size-8" title="Distribute horizontally" aria-label="Distribute horizontally" onClick={() => applyMoves(distribute(elements, selectedIds, "horizontal"))}>
              <AlignHorizontalDistributeCenter />
            </Button>
            <Button type="button" size="icon" variant="secondary" className="size-8" title="Distribute vertically" aria-label="Distribute vertically" onClick={() => applyMoves(distribute(elements, selectedIds, "vertical"))}>
              <AlignVerticalDistributeCenter />
            </Button>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {selectedIds.length >= 2 && !allOneGroup && (
          <Button type="button" size="sm" variant="secondary" onClick={() => groupSelection(store)}>
            <Group /> Group
          </Button>
        )}
        {grouped && (
          <Button type="button" size="sm" variant="secondary" onClick={() => ungroupSelection(store)}>
            <Ungroup /> Ungroup
          </Button>
        )}
      </div>
    </div>
  );
}
