import type { DesignElement } from "@pryntkit/design-schema";
import { renderSvg } from "@pryntkit/renderer";
import { imageUrl } from "@/lib/export";
import { useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { bounds, expandToGroups, inMarquee } from "./align";
import type { BuilderStore } from "./builder-store";

const SELECT = "#2a78d6";
const GUIDE = "#e11d48";
const SNAP = 4; // canvas units

type Corner = "nw" | "ne" | "sw" | "se";
type Rect = { x: number; y: number; width: number; height: number };

type Drag =
  | { mode: "move"; startX: number; startY: number; orig: Map<string, { x: number; y: number }>; box: Rect }
  | { mode: "resize"; id: string; corner: Corner; startX: number; startY: number; orig: Rect }
  | { mode: "resize-group"; corner: Corner; startX: number; startY: number; orig: Rect; members: Map<string, DesignElement> }
  | { mode: "marquee"; startX: number; startY: number; x: number; y: number; additive: boolean; base: string[] };

/** Snaps an edge/centre value to the canvas edges or centre; returns the adjustment and guide position. */
function snapAxis(start: number, size: number, extent: number): { delta: number; guide: number | null } {
  const targets = [0, extent / 2, extent];
  const points = [start, start + size / 2, start + size];
  let best: { delta: number; guide: number | null } = { delta: 0, guide: null };
  let bestDist = SNAP + 1;
  for (const p of points) {
    for (const t of targets) {
      const d = Math.abs(t - p);
      if (d <= SNAP && d < bestDist) {
        bestDist = d;
        best = { delta: t - p, guide: t };
      }
    }
  }
  return best;
}

const r = (n: number) => Math.round(n * 10) / 10;

export function BuilderCanvas({ store, zoom }: { store: BuilderStore; zoom: number }) {
  const doc = useStore(store, (s) => s.doc);
  const page = useStore(store, (s) => s.page);
  const selectedIds = useStore(store, (s) => s.selectedIds);
  const overlay = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });

  const { width: W, height: H } = doc.canvas;
  // Real renderer output: the builder shows exactly what customers and exports will get.
  const preview = useStore(store, (s) => s.preview);
  const svg = useMemo(() => {
    if (!preview) return renderSvg(doc, { page, imageResolver: imageUrl, fitSections: false });
    const shown = structuredClone(doc);
    const els = shown.pages[page]?.elements ?? [];
    const i = els.findIndex((e) => e.id === preview.id);
    if (i >= 0) els[i] = { ...els[i], ...preview.patch } as DesignElement;
    return renderSvg(shown, { page, imageResolver: imageUrl, fitSections: false });
  }, [doc, page, preview]);
  const elements = useMemo(() => doc.pages[page]?.elements ?? [], [doc, page]);
  const selected = elements.filter((e) => selectedIds.includes(e.id));
  const single = selected.length === 1 ? selected[0]! : null;
  const selectionBox = selected.length > 1 ? bounds(selected) : null;

  const toCanvas = (e: React.PointerEvent) => {
    const rect = overlay.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };

  const hitTest = (x: number, y: number): DesignElement | null => {
    for (let i = elements.length - 1; i >= 0; i--) {
      const el = elements[i]!;
      if (el.visible === false) continue;
      if (el.locked || (el.groupId && elements.some((member) => member.groupId === el.groupId && member.locked))) continue;
      const pad = el.type === "path" ? 6 : 0;
      if (x >= el.x - pad && x <= el.x + el.width + pad && y >= el.y - pad && y <= el.y + Math.max(el.height, 1) + pad) return el;
    }
    return null;
  };

  const startMove = (p: { x: number; y: number }, ids: string[]) => {
    const els = elements.filter((e) => ids.includes(e.id));
    if (!els.length || els.some((el) => el.locked)) return;
    setDrag({ mode: "move", startX: p.x, startY: p.y, orig: new Map(els.map((e) => [e.id, { x: e.x, y: e.y }])), box: bounds(els) });
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = toCanvas(e);
    overlay.current!.setPointerCapture(e.pointerId);
    const corner = (e.target as Element).getAttribute("data-corner") as Corner | null;
    if (corner && selectionBox) {
      setDrag({ mode: "resize-group", corner, startX: p.x, startY: p.y, orig: selectionBox, members: new Map(selected.map((el) => [el.id, structuredClone(el)])) });
      return;
    }
    if (corner && single) {
      setDrag({ mode: "resize", id: single.id, corner, startX: p.x, startY: p.y, orig: { x: single.x, y: single.y, width: single.width, height: single.height } });
      return;
    }
    const hit = hitTest(p.x, p.y);
    const st = store.getState();
    if (!hit) {
      // Empty canvas: start a selection box (Shift adds to the current selection).
      if (!e.shiftKey) st.setSelection([]);
      setDrag({ mode: "marquee", startX: p.x, startY: p.y, x: p.x, y: p.y, additive: e.shiftKey, base: e.shiftKey ? st.selectedIds : [] });
      return;
    }
    // Clicking a group member selects the whole group; double-click selects just that element.
    const unit = e.detail >= 2 ? [hit.id] : expandToGroups(elements, [hit.id]);
    if (e.shiftKey) {
      const already = unit.every((id) => st.selectedIds.includes(id));
      st.setSelection(already ? st.selectedIds.filter((id) => !unit.includes(id)) : [...new Set([...st.selectedIds, ...unit])]);
      return;
    }
    const ids = st.selectedIds.includes(hit.id) && e.detail < 2 ? st.selectedIds : unit;
    st.setSelection(ids);
    startMove(p, ids);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const p = toCanvas(e);
    if (drag.mode === "marquee") {
      setDrag({ ...drag, x: p.x, y: p.y });
      return;
    }
    const dx = p.x - drag.startX;
    const dy = p.y - drag.startY;
    if (drag.mode === "move") {
      // Snap the whole selection's bounding box to the page edges/centre.
      const sx = e.altKey ? { delta: 0, guide: null } : snapAxis(drag.box.x + dx, drag.box.width, W);
      const sy = e.altKey ? { delta: 0, guide: null } : snapAxis(drag.box.y + dy, drag.box.height, H);
      setGuides({ x: sx.guide, y: sy.guide });
      const mx = dx + sx.delta;
      const my = dy + sy.delta;
      store.getState().apply((s) => {
        for (const el of s.doc.pages[page]!.elements) {
          const o = drag.orig.get(el.id);
          if (o) {
            el.x = r(o.x + mx);
            el.y = r(o.y + my);
          }
        }
        return s;
      }, "drag-selection");
      return;
    }
    if (drag.mode === "resize-group") {
      const o = drag.orig;
      let { x, y, width, height } = o;
      if (drag.corner.includes("e")) width = Math.max(4, o.width + dx);
      if (drag.corner.includes("s")) height = Math.max(4, o.height + dy);
      if (drag.corner.includes("w")) { width = Math.max(4, o.width - dx); x = o.x + o.width - width; }
      if (drag.corner.includes("n")) { height = Math.max(4, o.height - dy); y = o.y + o.height - height; }
      if (e.shiftKey && o.width > 0 && o.height > 0) {
        const ratio = o.width / o.height;
        if (width / height > ratio) width = height * ratio;
        else height = width / ratio;
        if (drag.corner.includes("w")) x = o.x + o.width - width;
        if (drag.corner.includes("n")) y = o.y + o.height - height;
      }
      const sx = width / Math.max(o.width, 1);
      const sy = height / Math.max(o.height, 1);
      const fontScale = Math.min(sx, sy);
      store.getState().apply((s) => {
        for (const el of s.doc.pages[page]!.elements) {
          const source = drag.members.get(el.id);
          if (!source) continue;
          el.x = r(x + (source.x - o.x) * sx);
          el.y = r(y + (source.y - o.y) * sy);
          el.width = r(Math.max(1, source.width * sx));
          el.height = r(Math.max(1, source.height * sy));
          if (el.type === "text" && source.type === "text") {
            el.fontSize = r(Math.max(1, source.fontSize * fontScale));
            el.letterSpacing = r(source.letterSpacing * fontScale);
            if (source.boxes && el.boxes) {
              el.boxes.strokeWidth = r(source.boxes.strokeWidth * fontScale);
              el.boxes.gap = r(source.boxes.gap * fontScale);
              el.boxes.radius = r(source.boxes.radius * fontScale);
            }
          }
          if ((el.type === "rect" || el.type === "ellipse" || el.type === "path") && (source.type === "rect" || source.type === "ellipse" || source.type === "path") && source.strokeWidth !== undefined) {
            el.strokeWidth = r(source.strokeWidth * fontScale);
          }
          if (el.type === "rect" && source.type === "rect" && source.radius !== undefined) el.radius = r(source.radius * fontScale);
          if (el.type === "image" && source.type === "image" && source.frameStrokeWidth !== undefined) el.frameStrokeWidth = r(source.frameStrokeWidth * fontScale);
          if (el.type === "calendar" && source.type === "calendar") el.gridWidth = r(source.gridWidth * fontScale);
        }
        return s;
      }, "resize-group");
      return;
    }
    const o = drag.orig;
    let { x, y, width, height } = o;
    if (drag.corner.includes("e")) width = Math.max(4, o.width + dx);
    if (drag.corner.includes("s")) height = Math.max(4, o.height + dy);
    if (drag.corner.includes("w")) {
      width = Math.max(4, o.width - dx);
      x = o.x + o.width - width;
    }
    if (drag.corner.includes("n")) {
      height = Math.max(4, o.height - dy);
      y = o.y + o.height - height;
    }
    // Shift keeps proportions (useful for images and QR codes).
    if (e.shiftKey && o.width > 0 && o.height > 0) {
      const ratio = o.width / o.height;
      if (width / height > ratio) width = height * ratio;
      else height = width / ratio;
      if (drag.corner.includes("w")) x = o.x + o.width - width;
      if (drag.corner.includes("n")) y = o.y + o.height - height;
    }
    store.getState().updateElement(drag.id, { x: r(x), y: r(y), width: r(width), height: r(height) }, `resize:${drag.id}`);
  };

  const endDrag = () => {
    if (drag?.mode === "marquee") {
      const m = { x: Math.min(drag.startX, drag.x), y: Math.min(drag.startY, drag.y), width: Math.abs(drag.x - drag.startX), height: Math.abs(drag.y - drag.startY) };
      if (m.width > 2 || m.height > 2) {
        const editable = elements.filter((el) => !el.locked && (!el.groupId || !elements.some((member) => member.groupId === el.groupId && member.locked)));
        const hits = expandToGroups(editable, inMarquee(editable, m));
        store.getState().setSelection([...new Set([...drag.base, ...hits])]);
      }
    }
    setDrag(null);
    setGuides({ x: null, y: null });
  };

  const handle = 9 / zoom;
  const groupIds = new Set(selected.map((e) => e.groupId).filter(Boolean));

  return (
    <div className="relative shadow-2xl" style={{ width: W * zoom, height: H * zoom }}>
      <div
        className="absolute inset-0 [&>svg]:h-full [&>svg]:w-full"
        // Renderer output: schema-validated document, every value escaped.
        dangerouslySetInnerHTML={{ __html: svg }}
        aria-hidden
      />
      <svg
        ref={overlay}
        viewBox={`0 0 ${W} ${H}`}
        className="absolute inset-0 h-full w-full touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        role="application"
        aria-label="Design canvas. Click to select, Shift-click or drag a box to select several."
      >
        {(doc.pages[page]?.sections ?? []).filter((section) => selectedIds.some((id) => section.elementIds.includes(id))).map((section) => (
          <rect key={`section-${section.id}`} x={section.x} y={section.y} width={section.width} height={section.height} fill="rgba(4,171,239,.035)" stroke="#04ABEF" strokeWidth={1 / zoom} strokeDasharray={`${6 / zoom} ${4 / zoom}`} pointerEvents="none" />
        ))}
        {/* Outline every selected element; group members get a dashed outline. */}
        {selected.map((el) => (
          <rect
            key={el.id}
            x={el.x}
            y={el.y}
            width={el.width}
            height={Math.max(el.height, 1)}
            fill="none"
            stroke={SELECT}
            strokeWidth={(single ? 1.5 : 1) / zoom}
            strokeDasharray={el.groupId && groupIds.size ? `${4 / zoom} ${3 / zoom}` : undefined}
            transform={el.rotation ? `rotate(${el.rotation} ${el.x + el.width / 2} ${el.y + el.height / 2})` : undefined}
          />
        ))}
        {selectionBox && (
          <rect x={selectionBox.x} y={selectionBox.y} width={selectionBox.width} height={selectionBox.height} fill="none" stroke={SELECT} strokeWidth={1.5 / zoom} />
        )}
        {(single || selectionBox) && (["nw", "ne", "sw", "se"] as const).map((c) => {
          const box = selectionBox ?? single!;
          return <rect
            key={c}
            data-corner={c}
            x={(c.includes("w") ? box.x : box.x + box.width) - handle / 2}
            y={(c.includes("n") ? box.y : box.y + box.height) - handle / 2}
            width={handle}
            height={handle}
            fill="#ffffff"
            stroke={SELECT}
            strokeWidth={1.5 / zoom}
            style={{ cursor: c === "nw" || c === "se" ? "nwse-resize" : "nesw-resize" }}
          />;
        })}
        {drag?.mode === "marquee" && (
          <rect
            x={Math.min(drag.startX, drag.x)}
            y={Math.min(drag.startY, drag.y)}
            width={Math.abs(drag.x - drag.startX)}
            height={Math.abs(drag.y - drag.startY)}
            fill={SELECT}
            fillOpacity={0.08}
            stroke={SELECT}
            strokeWidth={1 / zoom}
          />
        )}
        {guides.x !== null && <line x1={guides.x} x2={guides.x} y1={0} y2={H} stroke={GUIDE} strokeWidth={1 / zoom} />}
        {guides.y !== null && <line y1={guides.y} y2={guides.y} x1={0} x2={W} stroke={GUIDE} strokeWidth={1 / zoom} />}
      </svg>
    </div>
  );
}
