import { designDocument, type DesignElement } from "@pryntkit/design-schema";
import { describe, expect, it } from "vitest";
import { colorOf, linkedColorTargets, syncLinkedColor } from "./color-links";
import { ICONS } from "./icon-library";
import { iconElements } from "./insert-dialogs";
import { frameClip, frameShapeKey, SHAPES, shapeElement } from "./shape-library";

const docWith = (elements: DesignElement[]) =>
  designDocument.parse({
    schemaVersion: 1,
    canvas: { width: 1000, height: 1000 },
    physical: { width: 100, height: 100, unit: "mm" },
    pages: [{ id: "p", background: "#ffffff", elements }],
  });

describe("shape library", () => {
  it("offers at least 30 distinct frame shapes, all valid as frames and as shapes", () => {
    expect(SHAPES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(SHAPES.map((s) => s.key)).size).toBe(SHAPES.length);
    const box = { x: 10, y: 10, width: 300, height: 200 };
    const frames = SHAPES.map((s, i) => ({ id: `f${i}`, type: "image" as const, ...box, src: "", fit: "cover" as const, clip: frameClip(s, box.width, box.height) }));
    const shapes = SHAPES.map((s, i) => shapeElement(s, `s${i}`, box, "#0f766e"));
    expect(() => docWith([...frames, ...shapes] as DesignElement[])).not.toThrow();
  });

  it("recognises the shape a frame uses, so the picker can highlight it", () => {
    for (const s of SHAPES) expect(frameShapeKey(frameClip(s, 300, 200))).toBe(s.key === "pill" ? "rounded" : s.key);
  });
});

describe("icon library", () => {
  it("has icons in every group, each a valid path, plain or on a holder", () => {
    expect(ICONS.length).toBeGreaterThan(100);
    let n = 0;
    const newId = (p: string) => `${p}-${n++}`;
    const els = ICONS.flatMap((icon, i) =>
      iconElements(icon, { x: 0, y: 0, width: 100, height: 100 }, i % 3 === 0 ? "none" : i % 3 === 1 ? "circle" : "square", { icon: "#ffffff", holder: "#0f766e" }, newId, () => `g${i}`),
    );
    expect(() => docWith(els)).not.toThrow();
  });
});

describe("colour links", () => {
  const doc = () =>
    docWith([
      { id: "title", type: "text", x: 0, y: 0, width: 100, height: 20, text: "Hi", fontFamily: "sans", fontSize: 12, color: "#111111", colorLink: "colour-1" },
      { id: "bar", type: "rect", x: 0, y: 30, width: 100, height: 10, fill: "#111111", colorLink: "colour-1" },
      { id: "icon", type: "path", x: 0, y: 50, width: 24, height: 24, d: "M0 0L24 24", fill: null, stroke: "#111111", view: { width: 24, height: 24 }, colorLink: "colour-1" },
      { id: "other", type: "rect", x: 0, y: 80, width: 10, height: 10, fill: "#111111" },
    ] as DesignElement[]);

  it("recolours every linked element (text colour, shape fill, icon stroke) and nothing else", () => {
    const d = doc();
    (d.pages[0]!.elements[1] as { fill: string }).fill = "#be185d";
    syncLinkedColor(d, "bar");
    expect(d.pages[0]!.elements.map(colorOf)).toEqual(["#be185d", "#be185d", "#be185d", "#111111"]);
  });

  it("gives a customer colour field one target per linked element", () => {
    expect(linkedColorTargets(doc(), "colour-1")).toEqual([
      { elementId: "title", property: "color" },
      { elementId: "bar", property: "fill" },
      { elementId: "icon", property: "stroke" },
    ]);
  });
});
