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
import { align, bounds, expandToGroups, type AlignMode, distribute, units } from "./align";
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

function createResponsiveSection(store: BuilderStore): string | null {
  const { doc, page, selectedIds, fields } = store.getState();
  const currentPage = doc.pages[page];
  if (!currentPage || selectedIds.length === 0) return null;
  const elements = currentPage.elements;
  const ids = expandToGroups(elements, selectedIds);
  const members = elements.filter((element) => ids.includes(element.id));
  if (!members.length) return null;
  const box = bounds(members);
  const width = Math.max(1, box.width * 1.5);
  const height = Math.max(1, box.height * 1.5);
  const editableTextIds = members.filter((element) => element.type === "text" && fields.some((field) => field.targets.some((target) => target.elementId === element.id && target.property === "text"))).map((element) => element.id);
  const referenceCharacters = members.filter((element) => element.type === "text" && editableTextIds.includes(element.id)).reduce((sum, element) => {
    if (element.type !== "text") return sum;
    const maxLength = fields.find((field) => field.targets.some((target) => target.elementId === element.id && target.property === "text"))?.maxLength ?? 1;
    return sum + (element.text.replace(/\*([^*]+)\*/g, "$1").replace(/\s/g, "").length || maxLength);
  }, 0);
  const referenceLines = members.filter((element) => element.type === "text" && editableTextIds.includes(element.id)).reduce((sum, element) => {
    if (element.type !== "text") return sum;
    const field = fields.find((item) => item.targets.some((target) => target.elementId === element.id && target.property === "text"));
    const lines = element.text.split(/[;\n]/).filter((line) => line.trim()).length;
    return sum + (lines || field?.maxLines || 1);
  }, 0);
  let serial = currentPage.sections.length + 1;
  while (currentPage.sections.some((section) => section.id === `section-${serial}`)) serial++;
  const sectionId = `section-${serial}`;
  store.getState().apply((snapshot) => {
    const targetPage = snapshot.doc.pages[page]!;
    for (const section of targetPage.sections ?? []) section.elementIds = section.elementIds.filter((id) => !ids.includes(id));
    targetPage.sections = (targetPage.sections ?? []).filter((section) => section.elementIds.length > 0);
    targetPage.sections.push({
      id: sectionId,
      name: `Section ${targetPage.sections.length + 1}`,
      x: box.x + box.width / 2 - width / 2,
      y: box.y + box.height / 2 - height / 2,
      width,
      height,
      elementIds: ids,
      textElementIds: editableTextIds,
      referenceCharacters: Math.max(1, referenceCharacters),
      referenceLines: Math.max(1, referenceLines),
    });
    return snapshot;
  });
  return sectionId;
}

/** Alignment, distribution and grouping for the current selection. */
export function AlignPanel({ store }: { store: BuilderStore }) {
  const doc = useStore(store, (s) => s.doc);
  const page = useStore(store, (s) => s.page);
  const selectedIds = useStore(store, (s) => s.selectedIds);
  const [reference, setReference] = useState<"selection" | "page">("selection");
  const [createdSectionId, setCreatedSectionId] = useState<string | null>(null);
  const elements = doc.pages[page]?.elements ?? [];
  const sections = doc.pages[page]?.sections ?? [];
  if (selectedIds.length === 0) return null;

  const unitCount = units(elements, selectedIds).length;
  const effective = unitCount < 2 ? "page" : reference;
  const grouped = elements.some((e) => selectedIds.includes(e.id) && e.groupId);
  const allOneGroup = unitCount === 1 && selectedIds.length > 1;
  const selectedSection = sections.find((section) => selectedIds.some((id) => section.elementIds.includes(id)))
    ?? sections.find((section) => section.id === createdSectionId);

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
        {selectedIds.length > 0 && (
          <button type="button" aria-pressed={!!selectedSection} disabled={!!selectedSection} style={selectedSection ? { backgroundColor: "#04ABEF", color: "#ffffff" } : undefined} className={cn("inline-flex h-9 items-center justify-center gap-2 rounded-full px-4 text-xs font-medium transition-colors", selectedSection ? "cursor-default disabled:opacity-100" : "bg-secondary text-secondary-foreground hover:bg-secondary-hover")} onClick={() => {
            const id = createResponsiveSection(store);
            if (id) setCreatedSectionId(id);
          }}>
            {selectedSection ? "Responsive section active" : "Create responsive section"}
          </button>
        )}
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
      {selectedSection && (
        <div className="grid gap-2 rounded-md border bg-surface p-2.5">
          <p className="text-xs font-medium">{selectedSection.name} · fits content to this area</p>
          <div className="grid grid-cols-2 gap-2">
            {(["width", "height"] as const).map((key) => <label key={key} className="grid gap-1 text-[11px] capitalize text-muted-foreground">Area {key}<input type="number" min={1} value={Math.round(selectedSection[key])} onChange={(event) => {
              const value = Number(event.target.value);
              if (!Number.isFinite(value) || value < 1) return;
              store.getState().apply((snapshot) => {
                const section = snapshot.doc.pages[page]!.sections.find((item) => item.id === selectedSection.id);
                if (section) section[key] = value;
                return snapshot;
              }, `section:${selectedSection.id}:${key}`);
            }} className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" /></label>)}
          </div>
          <p className="text-[11px] text-muted-foreground">Text and images scale together as customer text changes.</p>
          <Button type="button" size="sm" variant="ghost" className="w-fit text-destructive hover:text-destructive" onClick={() => store.getState().apply((snapshot) => {
            const targetPage = snapshot.doc.pages[page]!;
            targetPage.sections = targetPage.sections.filter((item) => item.id !== selectedSection.id);
            return snapshot;
          }, `remove-section:${selectedSection.id}`)}>Remove responsive section</Button>
        </div>
      )}
    </div>
  );
}
