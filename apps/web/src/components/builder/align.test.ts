import type { DesignElement } from "@pryntkit/design-schema";
import { describe, expect, it } from "vitest";
import { align, distribute, expandToGroups, inMarquee, units } from "./align";

const rect = (id: string, x: number, y: number, w: number, h: number, groupId?: string) =>
  ({ id, type: "rect", x, y, width: w, height: h, fill: "#000000", ...(groupId ? { groupId } : {}) }) as DesignElement;

const canvas = { width: 600, height: 800 };
const els = [rect("a", 10, 10, 100, 50), rect("b", 200, 100, 50, 50), rect("c1", 300, 300, 40, 40, "g"), rect("c2", 360, 320, 40, 40, "g")];

describe("groups", () => {
  it("expands a selection to whole groups and splits it into units", () => {
    expect(expandToGroups(els, ["c1"])).toEqual(["c1", "c2"]);
    expect(units(els, ["a", "c1", "c2"]).map((u) => u.map((e) => e.id))).toEqual([["a"], ["c1", "c2"]]);
  });
});

describe("align", () => {
  it("aligns several units to the selection bounds, moving groups as one", () => {
    const m = align(els, ["a", "c1", "c2"], "left", "selection", canvas);
    expect(m.get("a")).toEqual({ x: 10, y: 10 });
    // Group keeps its internal layout: c1 moves to x=10, c2 keeps its 60-unit offset.
    expect(m.get("c1")).toEqual({ x: 10, y: 300 });
    expect(m.get("c2")).toEqual({ x: 70, y: 320 });
  });

  it("aligns a single element or group to the page", () => {
    expect(align(els, ["b"], "center", "selection", canvas).get("b")).toEqual({ x: 275, y: 100 });
    const g = align(els, ["c1", "c2"], "bottom", "page", canvas);
    expect(g.get("c1")).toEqual({ x: 300, y: 740 });
    expect(g.get("c2")).toEqual({ x: 360, y: 760 });
    expect(align(els, ["a", "b"], "right", "page", canvas).get("a")).toEqual({ x: 500, y: 10 });
  });

  it("centres on the middle of the selection", () => {
    const m = align(els, ["a", "b"], "middle", "selection", canvas);
    // Selection spans y 10..150 → middle 80.
    expect(m.get("a")).toEqual({ x: 10, y: 55 });
    expect(m.get("b")).toEqual({ x: 200, y: 55 });
  });
});

describe("distribute", () => {
  it("spaces three or more units evenly", () => {
    const m = distribute(els, ["a", "b", "c1", "c2"], "horizontal");
    // a: 10..110, group: 300..400 stay; b (width 50) goes in the middle with equal gaps of 70.
    expect(m.get("a")).toEqual({ x: 10, y: 10 });
    expect(m.get("b")).toEqual({ x: 180, y: 100 });
    expect(m.get("c1")).toEqual({ x: 300, y: 300 });
    expect(distribute(els, ["a", "b"], "vertical").size).toBe(0);
  });
});

describe("inMarquee", () => {
  it("selects elements touching the marquee", () => {
    expect(inMarquee(els, { x: 0, y: 0, width: 220, height: 120 })).toEqual(["a", "b"]);
  });
});
