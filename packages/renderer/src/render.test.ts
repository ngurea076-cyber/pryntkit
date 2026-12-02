import { designDocument, type DesignDocument } from "@pryntkit/design-schema";
import { Resvg } from "@resvg/resvg-js";
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { calendarMonth, renderSvg, textWarnings } from "./render.js";

function makeDoc(qrContent: string, extra: object[] = []): DesignDocument {
  return designDocument.parse({
    schemaVersion: 1,
    canvas: { width: 600, height: 600 },
    physical: { width: 100, height: 100, unit: "mm" },
    bleed: 3,
    pages: [
      {
        id: "p",
        background: "#f4f4f4",
        elements: [
          { id: "qr", type: "qr", x: 100, y: 100, width: 400, height: 400, content: qrContent, foreground: "#111111", background: "#ffffff", errorCorrection: "M" },
          ...extra,
        ],
      },
    ],
  });
}

/** Rasterises the SVG and decodes it with an independent QR reader. */
function scan(svg: string): string | null {
  const img = new Resvg(svg, { fitTo: { mode: "width", value: 800 } }).render();
  const result = jsQR(new Uint8ClampedArray(img.pixels), img.width, img.height);
  return result?.data ?? null;
}

describe("QR rendering", () => {
  it.each([
    "https://pryntkit.co.ke/events/gala-2026?ref=poster",
    "https://wa.me/254712345678?text=Hello%20PryntKit",
    "WIFI:T:WPA;S:Cafe Kahawa;P:s3cret\\;pass;;",
    "Karibu! Ü ñ — Ksh 500",
  ])("produces a scannable vector QR for %s", (content) => {
    const svg = renderSvg(makeDoc(content));
    expect(svg).not.toContain("<image");
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(scan(svg)).toBe(content);
  });

  it("stays scannable when exported at physical size with bleed", () => {
    const content = "https://pryntkit.co.ke";
    const svg = renderSvg(makeDoc(content), { physicalSize: true, withBleed: true });
    expect(svg).toContain('width="106mm" height="106mm"');
    expect(svg).toContain('viewBox="-18 -18 636 636"');
    expect(scan(svg)).toBe(content);
  });
});

describe("renderSvg", () => {
  it("escapes text so user content can't inject markup", () => {
    const svg = renderSvg(
      makeDoc("x", [
        { id: "t", type: "text", x: 0, y: 0, width: 600, height: 40, text: '</text><script>alert(1)</script>"', fontFamily: "sans", fontSize: 20, color: "#000000" },
      ]),
    );
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;/text&gt;&lt;script&gt;");
  });

  it("skips hidden elements and adds a watermark only when asked", () => {
    const doc = makeDoc("x", [
      { id: "t", type: "text", x: 0, y: 0, width: 600, height: 40, text: "Secret", visible: false, fontFamily: "sans", fontSize: 20, color: "#000000" },
    ]);
    expect(renderSvg(doc)).not.toContain("Secret");
    expect(renderSvg(doc)).not.toContain("PREVIEW");
    expect(renderSvg(doc, { watermark: "PREVIEW" })).toContain("PREVIEW");
  });

  it("renders multi-line text as tspans and rejects missing pages", () => {
    const doc = makeDoc("x", [
      { id: "t", type: "text", x: 0, y: 0, width: 600, height: 100, text: "One\nTwo", fontFamily: "serif", fontSize: 20, color: "#000000", align: "center" },
    ]);
    const svg = renderSvg(doc);
    expect(svg.match(/<tspan/g)).toHaveLength(2);
    expect(svg).toContain('text-anchor="middle"');
    expect(() => renderSvg(doc, { page: 3 })).toThrow(RangeError);
  });
});

describe("boxed text", () => {
  const boxed = (extra: object = {}) =>
    makeDoc("x", [
      {
        id: "b", type: "text", x: 0, y: 520, width: 600, height: 60, text: "Ab C", fontFamily: "sans", fontSize: 40, color: "#ffffff", align: "left",
        boxes: { fill: "#2f4f4f", stroke: "#ff0000", strokeWidth: 4, padding: 0.15, gap: 8 }, ...extra,
      },
    ]);

  it("draws one box and one glyph per non-space character, laid out in fixed cells", () => {
    const svg = renderSvg(boxed());
    // Cell = 40 × 1.3 = 52; outline drawn inside the cell (inset by half the stroke).
    expect(svg.match(/<rect x="\d+" y="522"/g)).toHaveLength(3);
    expect(svg).toContain('<rect x="2" y="522" width="48" height="48"');
    expect(svg).toContain('<rect x="182" y="522"'); // "C" sits in the 4th slot: 3 × (52 + 8) + 2
    expect(svg.match(/>([A-Za-z])<\/text>/g)).toEqual([">A</text>", ">b</text>", ">C</text>"]);
  });

  it("renders the box fill and outline colours", () => {
    const img = new Resvg(renderSvg(boxed()), { fitTo: { mode: "original" } }).render();
    const at = (x: number, y: number) => Array.from(img.pixels.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3));
    expect(at(1, 560)).toEqual([255, 0, 0]); // outline (x 0–3)
    expect(at(10, 528)).toEqual([47, 79, 79]); // background
    expect(at(55, 545)).toEqual([244, 244, 244]); // gap shows the page
  });

  it("draws tall cells 1.5× as high as they are wide", () => {
    const svg = renderSvg(boxed({ text: "A", boxes: { fill: "#2f4f4f", stroke: null, padding: 0.15, gap: 8, shape: "tall" } }));
    expect(svg).toContain('<rect x="0" y="520" width="52" height="78"');
  });

  it("keeps box size fixed when the text gets shorter; only the position follows the alignment", async () => {
    const { boxedSize } = await import("./render.js");
    // Template sized for 7 characters; a customer enters 5.
    const el = { x: 0, width: boxedSize(boxed().pages[0]!.elements[1] as never, 7)!.width };
    expect(el.width).toBe(7 * 52 + 6 * 8);
    const xs = (align: string) => [...renderSvg(boxed({ ...el, text: "HELLO", align })).matchAll(/<rect x="([\d.]+)" y="522" width="48"/g)].map((m) => Number(m[1]));
    expect(xs("left")).toEqual([2, 62, 122, 182, 242]);
    expect(xs("center")).toEqual([62, 122, 182, 242, 302]); // shifted by 2 cells ÷ 2
    expect(xs("right")).toEqual([122, 182, 242, 302, 362]);
  });

  it("centres lines and warns when the cells overflow the box", () => {
    const svg = renderSvg(boxed({ align: "center", text: "AB" }));
    expect(svg).toContain('<rect x="246"'); // (600 - 112) / 2 + 2
    expect(textWarnings(boxed({ width: 100 }))).toEqual([{ elementId: "b", kind: "too_wide" }]);
  });
});

describe("textWarnings", () => {
  it("flags text that is likely too wide or too tall", () => {
    const doc = makeDoc("x", [
      { id: "ok", type: "text", x: 0, y: 0, width: 300, height: 40, text: "Short", fontFamily: "sans", fontSize: 20, color: "#000000" },
      { id: "wide", type: "text", x: 0, y: 0, width: 100, height: 40, text: "A very long headline indeed", fontFamily: "sans", fontSize: 20, color: "#000000" },
      { id: "tall", type: "text", x: 0, y: 0, width: 600, height: 30, text: "1\n2\n3", fontFamily: "sans", fontSize: 20, color: "#000000" },
    ]);
    expect(textWarnings(doc)).toEqual([
      { elementId: "wide", kind: "too_wide" },
      { elementId: "tall", kind: "too_tall" },
    ]);
  });
});

describe("bleed", () => {
  it("extends edge-touching rectangles into the bleed, leaving inner shapes alone", async () => {
    const { extendToBleed } = await import("./render.js");
    const canvas = { width: 600, height: 848 };
    const footer = { id: "f", type: "rect" as const, x: 0, y: 698, width: 600, height: 150, fill: "#000000" };
    expect(extendToBleed(footer, canvas, 18)).toMatchObject({ x: -18, y: 698, width: 636, height: 168 });
    const inner = { ...footer, x: 100, y: 100, width: 50, height: 50 };
    expect(extendToBleed(inner, canvas, 18)).toEqual(inner);
    expect(extendToBleed(footer, canvas, 0)).toEqual(footer);
  });
});

describe("calendar", () => {
  const cal = (extra: object = {}) =>
    makeDoc("x", [
      { id: "cal", type: "calendar", x: 20, y: 20, width: 560, height: 480, date: "2026-02-14", color: "#111111", ...extra },
    ]);

  it("lays out the month in UTC with the right first weekday", () => {
    // 1 February 2026 is a Sunday; 28 days fill exactly four weeks.
    const feb = calendarMonth("2026-02-14")!;
    expect(feb.title).toBe("February 2026");
    expect(feb.weeks).toHaveLength(4);
    expect(feb.weeks[0]![0]).toBe(1);
    // Monday-first moves the 1st to the last column.
    const mon = calendarMonth("2026-02-14", "monday")!;
    expect(mon.weekdays[0]).toBe("Monday");
    expect(mon.weeks[0]![6]).toBe(1);
    expect(calendarMonth("2028-02-29")!.weeks.flat().filter(Boolean)).toHaveLength(29); // leap year
    expect(calendarMonth("2027-02-29")).toBeNull();
    expect(calendarMonth("")).toBeNull();
  });

  it("draws every day, the heading and a heart around the chosen day", () => {
    const svg = renderSvg(cal());
    expect(svg).toContain(">FEBRUARY 2026<");
    for (const d of [1, 14, 28]) expect(svg).toContain(`>${d}</text>`);
    expect(svg).not.toContain(">29</text>");
    expect(svg).toMatch(/<path d="M[^"]+Z" fill="none" stroke="#d4202c"/); // heart outline
    expect(svg).toMatch(/fill="#d4202c">14<\/text>/); // marked number takes the marker colour
  });

  it("renders the marker in the raster export at the chosen day's cell", () => {
    const img = new Resvg(renderSvg(cal({ marker: "circle", markerFilled: true, gridColor: null })), { fitTo: { mode: "original" } }).render();
    const px = (x: number, y: number) => Array.from(img.pixels.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3));
    // Feb 14 2026 is Saturday (column 7) in week 2. Probe just inside the circle's edge.
    const unit = 480 / (1.1 + 0.45 + 4);
    const cx = Math.round(20 + 80 * 6.5);
    const cy = Math.round(20 + unit * 1.55 + unit * 1.5);
    expect(px(cx - 25, cy)).toEqual([212, 32, 44]);
    expect(px(cx - 80, cy)).not.toEqual([212, 32, 44]); // the 13th is not marked
  });

  it("shows a placeholder without a date and hides it in exports", () => {
    expect(renderSvg(cal({ date: "" }))).toContain("Pick a date");
    expect(renderSvg(cal({ date: "" }), { hidePlaceholders: true })).not.toContain("Pick a date");
  });
});

describe("shaped photo frames", () => {
  // A 1×1 red PNG, so the photo's pixels are easy to find.
  const red = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const framed = (clip: object, extra: object = {}) =>
    makeDoc("x", [{ id: "ph", type: "image", x: 100, y: 100, width: 400, height: 400, src: "upload:00000000-0000-4000-8000-000000000001", fit: "cover", clip, ...extra }]);
  const raster = (doc: DesignDocument) => {
    const img = new Resvg(renderSvg(doc, { imageResolver: () => red }), { fitTo: { mode: "original" } }).render();
    return (x: number, y: number) => Array.from(img.pixels.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3));
  };

  it("clips the photo to an ellipse", () => {
    const px = raster(framed({ shape: "ellipse" }));
    expect(px(300, 300)).toEqual([255, 0, 0]);
    expect(px(110, 110)).not.toEqual([255, 0, 0]); // corner of the box is outside the circle
  });

  it("stretches a custom path (heart drawn in a 100×100 box) to the frame", () => {
    const d = "M50 95 C20 70 0 55 0 30 C0 10 15 0 30 0 C40 0 47 6 50 15 C53 6 60 0 70 0 C85 0 100 10 100 30 C100 55 80 70 50 95 Z";
    const px = raster(framed({ shape: "path", d, viewWidth: 100, viewHeight: 100 }, { frameStroke: "#0000ff", frameStrokeWidth: 6 }));
    expect(px(300, 300)).toEqual([255, 0, 0]);
    expect(px(300, 112)).not.toEqual([255, 0, 0]); // the dip between the lobes
    expect(px(110, 480)).not.toEqual([255, 0, 0]); // bottom-left corner
    expect(px(300, 479)).toEqual([0, 0, 255]); // outline at the heart's tip (y = 100 + 0.95 × 400)
  });

  it("shapes the empty placeholder too", () => {
    expect(renderSvg(framed({ shape: "ellipse" }, { src: "" }))).toMatch(/<ellipse [^>]*fill="#e2e3e3"/);
  });
});

describe("scaled paths (library shapes and icons)", () => {
  it("stretches a path drawn in its view box to the element and rounds icon strokes", () => {
    const doc = makeDoc("x", [
      { id: "ic", type: "path", x: 100, y: 100, width: 240, height: 240, d: "M2 12H22", fill: null, stroke: "#ff0000", strokeWidth: 2, view: { width: 24, height: 24 }, rounded: true, rotation: 90 },
    ]);
    const svg = renderSvg(doc);
    expect(svg).toContain('transform="translate(100 100) scale(10 10)"');
    expect(svg).toContain('stroke-linecap="round"');
    // Rotation wraps the path (one transform attribute per element, valid XML).
    expect(svg).toMatch(/<g transform="rotate\(90 220 220\)"><path transform="translate/);
    const img = new Resvg(svg, { fitTo: { mode: "original" } }).render();
    const px = (x: number, y: number) => Array.from(img.pixels.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3));
    // Rotated 90°: the horizontal line (y = 12 → 220) becomes vertical at x = 220, 20 units thick.
    expect(px(220, 150)).toEqual([255, 0, 0]);
    expect(px(300, 220)).not.toEqual([255, 0, 0]);
  });
});
