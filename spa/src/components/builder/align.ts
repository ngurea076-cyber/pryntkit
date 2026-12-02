import type { DesignElement } from "@pryntkit/design-schema";

/**
 * Pure selection/alignment helpers for the builder. A "unit" is either a group (all elements
 * sharing a groupId) or a single ungrouped element; alignment and distribution move whole units.
 */

export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";
export type Reference = "selection" | "page";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function bounds(els: Pick<DesignElement, "x" | "y" | "width" | "height">[]): Box {
  const x1 = Math.min(...els.map((e) => e.x));
  const y1 = Math.min(...els.map((e) => e.y));
  const x2 = Math.max(...els.map((e) => e.x + e.width));
  const y2 = Math.max(...els.map((e) => e.y + Math.max(e.height, 0)));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/** Expands ids so that selecting any member of a group selects the whole group. */
export function expandToGroups(all: DesignElement[], ids: string[]): string[] {
  const groups = new Set(all.filter((e) => ids.includes(e.id) && e.groupId).map((e) => e.groupId!));
  return all.filter((e) => ids.includes(e.id) || (e.groupId && groups.has(e.groupId))).map((e) => e.id);
}

/** Splits a selection into movable units (groups or single elements), preserving page order. */
export function units(all: DesignElement[], ids: string[]): DesignElement[][] {
  const selected = all.filter((e) => ids.includes(e.id));
  const byGroup = new Map<string, DesignElement[]>();
  const out: DesignElement[][] = [];
  for (const el of selected) {
    if (!el.groupId) {
      out.push([el]);
      continue;
    }
    const list = byGroup.get(el.groupId);
    if (list) list.push(el);
    else {
      const fresh = [el];
      byGroup.set(el.groupId, fresh);
      out.push(fresh);
    }
  }
  return out;
}

const r = (n: number) => Math.round(n * 100) / 100;

/**
 * New x/y for every selected element. With reference "selection" and several units, units align
 * to the selection's bounds; with "page" (or a single unit) each unit aligns to the canvas.
 */
export function align(
  all: DesignElement[],
  ids: string[],
  mode: AlignMode,
  reference: Reference,
  canvas: { width: number; height: number },
): Map<string, { x: number; y: number }> {
  const groups = units(all, ids);
  const target: Box =
    reference === "page" || groups.length < 2 ? { x: 0, y: 0, width: canvas.width, height: canvas.height } : bounds(groups.flat());
  const moves = new Map<string, { x: number; y: number }>();
  for (const unit of groups) {
    const b = bounds(unit);
    let dx = 0;
    let dy = 0;
    if (mode === "left") dx = target.x - b.x;
    if (mode === "center") dx = target.x + target.width / 2 - (b.x + b.width / 2);
    if (mode === "right") dx = target.x + target.width - (b.x + b.width);
    if (mode === "top") dy = target.y - b.y;
    if (mode === "middle") dy = target.y + target.height / 2 - (b.y + b.height / 2);
    if (mode === "bottom") dy = target.y + target.height - (b.y + b.height);
    for (const el of unit) moves.set(el.id, { x: r(el.x + dx), y: r(el.y + dy) });
  }
  return moves;
}

/** Equal gaps between 3+ units along an axis (outermost units stay put). */
export function distribute(all: DesignElement[], ids: string[], axis: "horizontal" | "vertical"): Map<string, { x: number; y: number }> {
  const groups = units(all, ids);
  const moves = new Map<string, { x: number; y: number }>();
  if (groups.length < 3) return moves;
  const horiz = axis === "horizontal";
  const sorted = groups.map((u) => ({ u, b: bounds(u) })).sort((a, b) => (horiz ? a.b.x - b.b.x : a.b.y - b.b.y));
  const first = sorted[0]!.b;
  const last = sorted.at(-1)!.b;
  const span = horiz ? last.x + last.width - first.x : last.y + last.height - first.y;
  const sizes = sorted.reduce((s, { b }) => s + (horiz ? b.width : b.height), 0);
  const gap = (span - sizes) / (sorted.length - 1);
  let cursor = horiz ? first.x : first.y;
  for (const { u, b } of sorted) {
    const delta = cursor - (horiz ? b.x : b.y);
    for (const el of u) moves.set(el.id, { x: r(el.x + (horiz ? delta : 0)), y: r(el.y + (horiz ? 0 : delta)) });
    cursor += (horiz ? b.width : b.height) + gap;
  }
  return moves;
}

/** Elements whose boxes intersect a marquee rectangle. */
export function inMarquee(all: DesignElement[], m: Box): string[] {
  const x2 = m.x + m.width;
  const y2 = m.y + m.height;
  return all
    .filter((e) => e.visible !== false && e.x < x2 && e.x + e.width > m.x && e.y < y2 && e.y + Math.max(e.height, 1) > m.y)
    .map((e) => e.id);
}
