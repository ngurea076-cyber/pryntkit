import type { DesignElement } from "@pryntkit/design-schema";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@pryntkit/ui/components/dialog";
import { Input } from "@pryntkit/ui/components/input";
import { cn } from "@pryntkit/ui/lib/utils";
import { useMemo, useState } from "react";
import { type BuilderStore, uniqueGroupId, uniqueId } from "./builder-store";
import { ICON_GROUPS, ICONS, type LibraryIcon } from "./icon-library";
import { previewPath, SHAPES, shapeElement } from "./shape-library";

/** Adds elements to the current page (in order, so later ones sit on top) and selects the last. */
function addToPage(store: BuilderStore, make: (newId: (prefix: string) => string, groupId: () => string) => DesignElement[]) {
  const { page } = store.getState();
  store.getState().apply((s) => {
    const els = s.doc.pages[page]!.elements;
    const made: DesignElement[] = [];
    // Ids must be unique across the whole document, including elements made in this call.
    const newId = (prefix: string) => uniqueId({ ...s.doc, pages: [...s.doc.pages, { id: "_", background: "#ffffff", elements: made, sections: [] }] }, prefix);
    for (const el of make(newId, () => uniqueGroupId(s.doc))) made.push(el);
    els.push(...made);
    const ids = made.map((e) => e.id);
    queueMicrotask(() => store.getState().setSelection(ids));
    return s;
  });
}

function centredBox(store: BuilderStore, aspect = 1, share = 0.3) {
  const { width: W, height: H } = store.getState().doc.canvas;
  const width = Math.round(Math.min(W, H) * share);
  const height = Math.round(width * aspect);
  return { x: Math.round((W - width) / 2), y: Math.round((H - height) / 2), width, height };
}

export function ShapesDialog({ store, open, onOpenChange }: { store: BuilderStore; open: boolean; onOpenChange: (open: boolean) => void }) {
  const add = (make: (newId: (p: string) => string) => DesignElement[]) => {
    addToPage(store, make);
    onOpenChange(false);
  };
  const W = store.getState().doc.canvas.width;
  const line = (dashed: boolean) =>
    add((newId) => {
      const box = centredBox(store, 0, 0.6);
      return [{ id: newId("line"), type: "path", ...box, height: 1, d: `M0 0 H${box.width}`, fill: null, stroke: "#171a20", strokeWidth: Math.max(2, Math.round(W / 300)), ...(dashed ? { strokeDasharray: "12 8" } : {}) }];
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Shapes</DialogTitle>
          <DialogDescription>Click a shape to add it. Any shape can later become a photo frame.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <button type="button" onClick={() => line(false)} className="flex-1 rounded bg-secondary px-3 py-2 text-xs hover:bg-secondary-hover">Line</button>
          <button type="button" onClick={() => line(true)} className="flex-1 rounded bg-secondary px-3 py-2 text-xs hover:bg-secondary-hover">Dashed line</button>
        </div>
        <ul aria-label="Shapes" className="grid max-h-[60vh] grid-cols-5 gap-2 overflow-y-auto sm:grid-cols-6">
          {SHAPES.map((shape) => (
            <li key={shape.key}>
              <button
                type="button"
                aria-label={`Add ${shape.label}`}
                title={shape.label}
                onClick={() => add((newId) => [shapeElement(shape, newId(shape.key), centredBox(store), "#0f766e")])}
                className="grid w-full gap-1 rounded bg-secondary p-2 text-[10px] text-muted-foreground hover:bg-secondary-hover"
              >
                <svg viewBox="-4 -4 108 108" className="aspect-square w-full text-primary-text" aria-hidden>
                  <path d={previewPath(shape)} fill="currentColor" />
                </svg>
                <span className="truncate">{shape.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

type Holder = "none" | "circle" | "square";

/** Icon elements: the line icon, optionally on a filled circle or rounded square, grouped together. */
export function iconElements(icon: LibraryIcon, box: { x: number; y: number; width: number; height: number }, holder: Holder, colors: { icon: string; holder: string }, newId: (p: string) => string, groupId: () => string): DesignElement[] {
  const iconEl = (b: typeof box): DesignElement => ({ id: newId(`icon-${icon.key}`), type: "path", ...b, d: icon.d, fill: null, stroke: colors.icon, strokeWidth: 2, view: { width: 24, height: 24 }, rounded: true });
  if (holder === "none") return [iconEl(box)];
  const group = groupId();
  const inset = box.width * 0.22;
  const back: DesignElement =
    holder === "circle"
      ? { id: newId("icon-holder"), type: "ellipse", ...box, fill: colors.holder, groupId: group }
      : { id: newId("icon-holder"), type: "rect", ...box, fill: colors.holder, radius: Math.round(box.width * 0.2), groupId: group };
  return [back, { ...iconEl({ x: box.x + inset, y: box.y + inset, width: box.width - 2 * inset, height: box.height - 2 * inset }), groupId: group }];
}

export function IconsDialog({ store, open, onOpenChange }: { store: BuilderStore; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string>("All");
  const [holder, setHolder] = useState<Holder>("none");
  const [iconColor, setIconColor] = useState("#171a20");
  const [holderColor, setHolderColor] = useState("#0f766e");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ICONS.filter((i) => (group === "All" || i.group === group) && (!q || i.label.toLowerCase().includes(q) || i.key.includes(q) || i.group.toLowerCase().includes(q)));
  }, [query, group]);
  // On a holder the icon is usually light; keep the chosen colours visible in the grid.
  const tint = holder === "none" ? iconColor : holderColor;

  const add = (icon: LibraryIcon) => {
    addToPage(store, (newId, groupId) => iconElements(icon, centredBox(store, 1, 0.16), holder, { icon: iconColor, holder: holderColor }, newId, groupId));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Icons</DialogTitle>
          <DialogDescription>Phone, location, events, food and more. Add an icon on its own or inside a holder.</DialogDescription>
        </DialogHeader>
        <Input aria-label="Search icons" placeholder="Search icons, e.g. phone, cake, church" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div role="tablist" aria-label="Icon categories" className="flex flex-wrap gap-1">
          {["All", ...ICON_GROUPS].map((g) => (
            <button key={g} type="button" role="tab" aria-selected={group === g} onClick={() => setGroup(g)} className={cn("rounded px-2.5 py-1 text-xs", group === g ? "bg-ink text-ink-foreground" : "bg-secondary")}>
              {g}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div role="radiogroup" aria-label="Icon holder" className="flex gap-1">
            {(["none", "circle", "square"] as const).map((h) => (
              <button key={h} type="button" role="radio" aria-checked={holder === h} onClick={() => {
                  setHolder(h);
                  // Light icon on a holder, dark icon on its own, unless a custom colour was chosen.
                  if (h !== "none" && iconColor === "#171a20") setIconColor("#ffffff");
                  if (h === "none" && iconColor === "#ffffff") setIconColor("#171a20");
                }} className={cn("rounded px-2.5 py-1", holder === h ? "bg-ink text-ink-foreground" : "bg-secondary")}>
                {h === "none" ? "Icon only" : h === "circle" ? "In a circle" : "In a square"}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1">
            Icon <input type="color" aria-label="Icon colour" value={iconColor} onChange={(e) => setIconColor(e.target.value)} className="h-7 w-8 rounded" />
          </label>
          {holder !== "none" && (
            <label className="flex items-center gap-1">
              Holder <input type="color" aria-label="Holder colour" value={holderColor} onChange={(e) => setHolderColor(e.target.value)} className="h-7 w-8 rounded" />
            </label>
          )}
        </div>
        <ul aria-label="Icons" className="grid max-h-[50vh] grid-cols-6 gap-2 overflow-y-auto sm:grid-cols-8">
          {shown.map((icon) => (
            <li key={icon.key}>
              <button type="button" aria-label={`Add ${icon.label} icon`} title={icon.label} onClick={() => add(icon)} className="flex aspect-square w-full items-center justify-center rounded bg-secondary hover:bg-secondary-hover">
                <svg viewBox="0 0 24 24" className="size-3/5" aria-hidden>
                  {holder !== "none" && (holder === "circle" ? <circle cx="12" cy="12" r="12" fill={tint} /> : <rect width="24" height="24" rx="5" fill={tint} />)}
                  <g transform={holder === "none" ? undefined : "translate(5.3 5.3) scale(0.56)"}>
                    <path d={icon.d} fill="none" stroke={iconColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                  </g>
                </svg>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="col-span-full py-6 text-center text-sm text-muted-foreground">No icons match “{query}”.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
