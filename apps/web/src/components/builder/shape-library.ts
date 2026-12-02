import type { DesignElement } from "@pryntkit/design-schema";

/**
 * Outline shapes drawn in a 100 × 100 box. The same list powers the "Shapes" menu (filled paths)
 * and the photo-frame shape picker (clip paths), so a frame and a shape always match.
 */
export interface LibraryShape {
  key: string;
  label: string;
  /** Path data in the 100 × 100 box; null for shapes the renderer draws natively. */
  d: string | null;
  native?: "rect" | "rounded" | "ellipse" | "pill";
}

const f = (n: number) => String(Math.round(n * 100) / 100);
const pt = (x: number, y: number) => `${f(x)} ${f(y)}`;
const polygon = (points: [number, number][]) => `M${points.map(([x, y]) => pt(x, y)).join("L")}Z`;

/** Regular polygon filling the box; the first corner points straight up. */
function regular(n: number, turn = 0): string {
  return polygon(Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n + turn;
    return [50 + 50 * Math.cos(a), 50 + 50 * Math.sin(a)];
  }));
}

function star(points: number, inner: number): string {
  return polygon(Array.from({ length: points * 2 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 ? 50 * inner : 50;
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
  }));
}

/**
 * Circle of `n` outward bumps: semicircles (bulge 1) for a stamp edge, or near-full circles
 * (bulge > 1, drawn as the large arc) for flower petals.
 */
function scallop(n: number, radius: number, bulge: number): string {
  const corners = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [50 + radius * Math.cos(a), 50 + radius * Math.sin(a)] as const;
  });
  const chord = 2 * radius * Math.sin(Math.PI / n);
  const r = (chord / 2) * bulge;
  const large = bulge > 1 ? 1 : 0;
  return `M${pt(...corners[0]!)}${corners.map((_, i) => `A${f(r)} ${f(r)} 0 ${large} 1 ${pt(...corners[(i + 1) % n]!)}`).join("")}Z`;
}

export const SHAPES: LibraryShape[] = [
  { key: "square", label: "Square", d: null, native: "rect" },
  { key: "rounded", label: "Rounded square", d: null, native: "rounded" },
  { key: "circle", label: "Circle", d: null, native: "ellipse" },
  { key: "pill", label: "Pill", d: null, native: "pill" },
  { key: "arch", label: "Arch", d: "M0 100V50A50 50 0 0 1 100 50V100Z" },
  { key: "pointed-arch", label: "Pointed arch", d: "M0 100V45C0 22 22 6 50 0C78 6 100 22 100 45V100Z" },
  { key: "triangle", label: "Triangle", d: polygon([[50, 0], [100, 100], [0, 100]]) },
  { key: "diamond", label: "Diamond", d: polygon([[50, 0], [100, 50], [50, 100], [0, 50]]) },
  { key: "pentagon", label: "Pentagon", d: regular(5) },
  { key: "hexagon", label: "Hexagon", d: regular(6, Math.PI / 6) },
  { key: "octagon", label: "Octagon", d: regular(8, Math.PI / 8) },
  { key: "star", label: "Star", d: star(5, 0.45) },
  { key: "star-6", label: "Six-point star", d: star(6, 0.58) },
  { key: "burst", label: "Burst", d: star(12, 0.78) },
  { key: "seal", label: "Seal", d: star(24, 0.88) },
  {
    key: "heart",
    label: "Heart",
    d: "M50 97C18 74 0 55 0 33C0 13 14 2 29 2C39 2 46 8 50 17C54 8 61 2 71 2C86 2 100 13 100 33C100 55 82 74 50 97Z",
  },
  { key: "stamp", label: "Stamp", d: scallop(16, 46, 1) },
  { key: "flower", label: "Flower", d: scallop(6, 28, 1.15) },
  { key: "flower-8", label: "Daisy", d: scallop(8, 31, 1.15) },
  { key: "shield", label: "Shield", d: "M50 0L100 14V45C100 72 80 90 50 100C20 90 0 72 0 45V14Z" },
  { key: "drop", label: "Drop", d: "M50 0C50 0 90 45 90 65A40 35 0 0 1 10 65C10 45 50 0 50 0Z" },
  { key: "leaf", label: "Leaf", d: "M0 100A100 100 0 0 1 100 0A100 100 0 0 1 0 100Z" },
  { key: "speech", label: "Speech bubble", d: "M12 0H88A12 12 0 0 1 100 12V66A12 12 0 0 1 88 78H40L18 100V78H12A12 12 0 0 1 0 66V12A12 12 0 0 1 12 0Z" },
  { key: "cross", label: "Cross", d: polygon([[33, 0], [67, 0], [67, 33], [100, 33], [100, 67], [67, 67], [67, 100], [33, 100], [33, 67], [0, 67], [0, 33], [33, 33]]) },
  { key: "parallelogram", label: "Slanted", d: polygon([[22, 0], [100, 0], [78, 100], [0, 100]]) },
  { key: "trapezoid", label: "Trapezoid", d: polygon([[18, 0], [82, 0], [100, 100], [0, 100]]) },
  { key: "arrow", label: "Arrow", d: polygon([[0, 25], [60, 25], [60, 0], [100, 50], [60, 100], [60, 75], [0, 75]]) },
  { key: "chevron", label: "Chevron", d: polygon([[0, 0], [70, 0], [100, 50], [70, 100], [0, 100], [30, 50]]) },
  { key: "ticket", label: "Ticket", d: "M0 0H100V38A12 12 0 0 0 100 62V100H0V62A12 12 0 0 0 0 38Z" },
  { key: "cut-corners", label: "Cut corners", d: polygon([[15, 0], [85, 0], [100, 15], [100, 85], [85, 100], [15, 100], [0, 85], [0, 15]]) },
  { key: "tag", label: "Tag", d: polygon([[0, 0], [72, 0], [100, 50], [72, 100], [0, 100]]) },
  { key: "cloud", label: "Cloud", d: "M20 85A18 18 0 0 1 22 49A24 24 0 0 1 64 28A20 20 0 0 1 86 52A17 17 0 0 1 80 85Z" },
  { key: "moon", label: "Moon", d: "M62 2A50 50 0 1 0 98 62A38 38 0 0 1 62 2Z" },
  { key: "blob", label: "Blob", d: "M52 2C76 2 98 18 98 46C98 74 80 98 50 98C22 98 2 80 4 54C6 30 26 2 52 2Z" },
];

/** Corner radius in canvas units for "rounded" (12 % of the short side) and "pill" (half of it). */
const radiusFor = (key: string, w: number, h: number) => (key === "pill" ? Math.min(w, h) / 2 : Math.min(w, h) * 0.12);

type ImageEl = Extract<DesignElement, { type: "image" }>;

/** The clip a photo frame of this shape uses. */
export function frameClip(shape: LibraryShape, w: number, h: number): NonNullable<ImageEl["clip"]> {
  if (shape.native === "ellipse") return { shape: "ellipse" };
  if (shape.native) return { shape: "rect", radius: shape.native === "rect" ? 0 : radiusFor(shape.key, w, h) };
  return { shape: "path", d: shape.d!, viewWidth: 100, viewHeight: 100 };
}

/** Which library shape a frame currently uses (for highlighting the picker). */
export function frameShapeKey(clip: ImageEl["clip"]): string {
  if (!clip) return "square";
  if (clip.shape === "ellipse") return "circle";
  if (clip.shape === "rect") return clip.radius ? "rounded" : "square";
  return SHAPES.find((s) => s.d === clip.d)?.key ?? "custom";
}

/** A filled shape element, ready to add to a page. */
export function shapeElement(shape: LibraryShape, id: string, box: { x: number; y: number; width: number; height: number }, fill: string): DesignElement {
  if (shape.native === "ellipse") return { id, type: "ellipse", ...box, fill };
  if (shape.native) return { id, type: "rect", ...box, fill, ...(shape.native === "rect" ? {} : { radius: radiusFor(shape.key, box.width, box.height) }) };
  return { id, type: "path", ...box, d: shape.d!, fill, view: { width: 100, height: 100 } };
}

/** Small preview path for buttons (native shapes drawn as paths too). */
export function previewPath(shape: LibraryShape): string {
  switch (shape.native) {
    case "rect":
      return "M0 0H100V100H0Z";
    case "rounded":
      return "M12 0H88A12 12 0 0 1 100 12V88A12 12 0 0 1 88 100H12A12 12 0 0 1 0 88V12A12 12 0 0 1 12 0Z";
    case "pill":
      return "M25 15H75A35 35 0 0 1 75 85H25A35 35 0 0 1 25 15Z";
    case "ellipse":
      return "M0 50A50 50 0 1 0 100 50A50 50 0 1 0 0 50Z";
    default:
      return shape.d!;
  }
}
