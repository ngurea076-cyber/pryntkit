/**
 * Editable design documents for the development sample catalog.
 * Each layout returns a canonical document plus the fields a customer may edit.
 * Previews are rendered from these documents by @pryntkit/renderer (single rendering path).
 */
import type { DesignDocumentInput, TemplateFieldInput } from "@pryntkit/design-schema";

export interface Palette {
  bg: string;
  primary: string;
  accent: string;
  ink: string;
  light: string;
}

export type LayoutKind =
  | "poster"
  | "flyer"
  | "business-card"
  | "invitation"
  | "certificate"
  | "social"
  | "menu"
  | "rollup"
  | "event-pass"
  | "photo-post";

export interface LayoutSpec {
  kind: LayoutKind;
  palette: Palette;
  eyebrow: string;
  headline: string[];
  subline: string;
  details: string[];
}

export interface Physical {
  width: number;
  height: number;
  unit: "mm" | "px";
}

export interface DesignBundle {
  document: DesignDocumentInput;
  fields: TemplateFieldInput[];
}

type El = DesignDocumentInput["pages"][number]["elements"][number];
type Family = "sans" | "serif" | "display";

interface TextOpts {
  size: number;
  color: string;
  weight?: 400 | 500 | 600 | 700 | 800;
  family?: Family;
  align?: "left" | "center" | "right";
  italic?: boolean;
  spacing?: number;
  uppercase?: boolean;
  /** Distance between baselines (canvas units) for multi-line text. */
  gap?: number;
  width?: number;
  lines?: number;
}

/** Text box positioned by its first baseline (as designers think about type). */
function text(id: string, x: number, baseline: number, value: string, o: TextOpts): El {
  const width = o.width ?? 500;
  const align = o.align ?? "left";
  const left = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
  const lineHeight = o.gap ? o.gap / o.size : 1.2;
  const lines = o.lines ?? Math.max(1, value.split("\n").length);
  return {
    id,
    type: "text",
    x: left,
    y: baseline - o.size * 0.8,
    width,
    height: o.size * (1 + (lines - 1) * lineHeight) + o.size * 0.25,
    text: value,
    fontFamily: o.family ?? "sans",
    fontSize: o.size,
    fontWeight: o.weight ?? 400,
    italic: o.italic ?? false,
    color: o.color,
    align,
    lineHeight,
    letterSpacing: o.spacing ?? 0,
    uppercase: o.uppercase ?? false,
  };
}

const rect = (id: string, x: number, y: number, width: number, height: number, fill: string | null, extra: Partial<El> = {}): El =>
  ({ id, type: "rect", x, y, width, height, fill, ...extra }) as El;

const circle = (id: string, cx: number, cy: number, r: number, fill: string | null, extra: Partial<El> = {}): El =>
  ({ id, type: "ellipse", x: cx - r, y: cy - r, width: r * 2, height: r * 2, fill, ...extra }) as El;

const path = (id: string, d: string, fill: string | null, extra: Partial<El> = {}): El =>
  ({ id, type: "path", x: 0, y: 0, width: 1, height: 1, d, fill, ...extra }) as El;

const qr = (id: string, x: number, y: number, size: number, content: string, fg: string, bg: string): El => ({
  id,
  type: "qr",
  x,
  y,
  width: size,
  height: size,
  content,
  foreground: fg,
  background: bg,
  errorCorrection: "M",
  quietZone: 4,
});

function doc(width: number, nominalHeight: number, physical: Physical, background: string, elements: El[]): DesignDocumentInput {
  const height = Math.round(((width * physical.height) / physical.width) * 100) / 100;
  // Shapes that reached the nominal bottom edge must still reach the true edge.
  for (const el of elements) {
    if (el.type === "rect" && Math.abs(el.y + el.height - nominalHeight) < 0.01) el.height += height - nominalHeight;
  }
  return {
    schemaVersion: 1,
    // Exact physical proportions (layouts are drawn on a nominal height; the difference is < 0.5%).
    canvas: { width, height },
    physical,
    bleed: physical.unit === "mm" ? 3 : 0,
    pages: [{ id: "page-1", background, elements }],
  };
}

const f = {
  text: (key: string, label: string, elementId: string, def: string, maxLength: number, extra: Partial<TemplateFieldInput> = {}): TemplateFieldInput => ({
    key, label, type: "text", targets: [{ elementId, property: "text" }], default: def, maxLength, ...extra,
  }),
  multiline: (key: string, label: string, elementId: string, def: string, maxLength: number, maxLines: number, extra: Partial<TemplateFieldInput> = {}): TemplateFieldInput => ({
    key, label, type: "multiline", targets: [{ elementId, property: "text" }], default: def, maxLength, maxLines, ...extra,
  }),
  color: (key: string, label: string, targets: TemplateFieldInput["targets"], def: string, palette: string[]): TemplateFieldInput => ({
    key, label, type: "color", targets, default: def, allowedColors: [...new Set([def, ...palette])],
  }),
  qr: (key: string, label: string, elementId: string, def: string, extra: Partial<TemplateFieldInput> = {}): TemplateFieldInput => ({
    key, label, type: "qr", targets: [{ elementId, property: "content" }], default: def, help: "A website, WhatsApp link, email, phone number or text.", ...extra,
  }),
  toggle: (key: string, label: string, elementIds: string[], def: "true" | "false"): TemplateFieldInput => ({
    key, label, type: "checkbox", targets: elementIds.map((elementId) => ({ elementId, property: "visible" as const })), default: def,
  }),
};

/** Alternative brand colours offered for "accent"/"brand" fields. */
const SWATCHES = ["#0f766e", "#1d4ed8", "#be185d", "#c2410c", "#166534", "#6d28d9", "#171a20", "#ca8a04"];

function poster(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const W = 600;
  const H = 848;
  return {
    document: doc(W, H, physical, p.bg, [
      circle("sun-outer", 520, 120, 230, p.primary),
      circle("sun-inner", 520, 120, 150, p.accent),
      path("stripe", "M-39.6 645.6L376.3 587.1L382.4 630.7L-33.5 689.1Z", p.accent),
      text("eyebrow", 48, 330, s.eyebrow, { size: 20, color: p.primary, weight: 700, spacing: 4, uppercase: true }),
      text("headline", 48, 400, s.headline.join("\n"), { size: 72, color: p.ink, weight: 800, gap: 74, lines: 2, width: 520 }),
      text("subline", 48, 558, s.subline, { size: 24, color: p.ink, width: 520 }),
      rect("footer", 0, H - 150, W, 150, p.ink),
      text("details", 48, H - 95, s.details.join("\n"), { size: 24, color: p.light, weight: 600, gap: 36, lines: 2, width: 380 }),
      qr("qr", 450, H - 136, 122, "https://example.co.ke", "#111111", "#ffffff"),
    ]),
    fields: [
      f.text("eyebrow", "Small heading", "eyebrow", s.eyebrow, 28),
      f.multiline("headline", "Headline", "headline", s.headline.join("\n"), 30, 2, { required: true, help: "Up to 2 short lines." }),
      f.text("subline", "Tagline", "subline", s.subline, 44),
      f.multiline("details", "Date, time & place", "details", s.details.join("\n"), 60, 2),
      f.color("accent", "Accent colour", [{ elementId: "sun-inner", property: "fill" }, { elementId: "stripe", property: "fill" }], p.accent, SWATCHES),
      f.toggle("show_qr", "Show QR code", ["qr"], "true"),
      f.qr("qr", "QR code link", "qr", "https://example.co.ke", { visibleWhen: { field: "show_qr", equals: "true" } }),
    ],
  };
}

function flyer(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const details = s.details.map((d) => `•  ${d}`).join("\n");
  return {
    document: doc(600, 848, physical, p.light, [
      path("band", "M0 0 H600 V360 L0 460 Z", p.primary),
      path("band-edge", "M0 460 L600 360 V390 L0 490 Z", p.accent),
      text("eyebrow", 48, 90, s.eyebrow, { size: 18, color: p.accent, weight: 700, spacing: 3, uppercase: true }),
      text("headline", 48, 170, s.headline.join("\n"), { size: 60, color: p.light, weight: 800, gap: 64, lines: 2 }),
      text("subline", 48, 560, s.subline, { size: 28, color: p.ink, weight: 700 }),
      text("details", 48, 620, details, { size: 22, color: p.ink, gap: 48, lines: 4 }),
    ]),
    fields: [
      f.text("eyebrow", "Small heading", "eyebrow", s.eyebrow, 30),
      f.multiline("headline", "Business name", "headline", s.headline.join("\n"), 24, 2, { required: true }),
      f.text("subline", "List heading", "subline", s.subline, 32),
      f.multiline("details", "List (one item per line)", "details", details, 140, 4),
      f.color("brand", "Brand colour", [{ elementId: "band", property: "fill" }], p.primary, SWATCHES),
    ],
  };
}

function businessCard(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const name = s.headline.join(" ");
  const first = name.split(" ")[0] ?? "";
  return {
    document: doc(850, 550, physical, p.light, [
      rect("panel", 0, 0, 300, 550, p.primary),
      circle("ring", 150, 235, 78, null, { stroke: p.accent, strokeWidth: 10 }),
      text("initial", 150, 255, first.slice(0, 1), { size: 64, color: p.light, weight: 800, align: "center", width: 140 }),
      text("label", 150, 400, first, { size: 20, color: p.light, weight: 700, align: "center", spacing: 4, uppercase: true, width: 260 }),
      text("name", 360, 170, name, { size: 46, color: p.ink, weight: 800, width: 460 }),
      text("title", 360, 215, s.subline, { size: 24, color: p.primary, weight: 600, width: 460 }),
      rect("rule", 360, 245, 70, 6, p.accent),
      text("details", 360, 320, s.details.join("\n"), { size: 24, color: p.ink, gap: 46, lines: 3, width: 320 }),
      qr("qr", 700, 390, 130, "https://example.co.ke", p.ink, p.light),
    ]),
    fields: [
      f.text("name", "Full name", "name", name, 22, { required: true }),
      f.text("title", "Job title", "title", s.subline, 30),
      f.multiline("details", "Contact details", "details", s.details.join("\n"), 90, 3, { help: "Phone, email and location — one per line." }),
      f.text("initial", "Monogram letter", "initial", first.slice(0, 1), 2),
      f.text("label", "Monogram label", "label", first, 14),
      f.color("brand", "Brand colour", [{ elementId: "panel", property: "fill" }, { elementId: "title", property: "color" }], p.primary, SWATCHES),
      f.toggle("show_qr", "Show QR code", ["qr"], "true"),
      f.qr("qr", "QR code link", "qr", "https://example.co.ke", { visibleWhen: { field: "show_qr", equals: "true" } }),
    ],
  };
}

function invitation(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const W = 600;
  const [, venue = "", time = ""] = s.details;
  return {
    document: doc(W, 840, physical, p.bg, [
      rect("frame", 28, 28, W - 56, 784, null, { stroke: p.accent, strokeWidth: 3 }),
      rect("frame-inner", 44, 44, W - 88, 752, null, { stroke: p.accent, strokeWidth: 1 }),
      path("arc", "M210 170 Q300 120 390 170", null, { stroke: p.primary, strokeWidth: 3 }),
      circle("dot", 300, 132, 9, p.primary),
      text("eyebrow", W / 2, 240, s.eyebrow, { size: 22, color: p.primary, family: "serif", italic: true, align: "center" }),
      text("names", W / 2, 340, s.headline.join("\n"), { size: 64, color: p.ink, family: "serif", align: "center", gap: 76, lines: 2 }),
      text("subline", W / 2, 502, s.subline, { size: 22, color: p.primary, family: "serif", italic: true, align: "center" }),
      rect("divider", W / 2 - 40, 532, 80, 2, p.accent),
      text("date", W / 2, 592, "", { size: 22, color: p.ink, family: "serif", align: "center" }),
      text("venue", W / 2, 630, venue, { size: 22, color: p.ink, family: "serif", align: "center" }),
      text("time", W / 2, 668, time, { size: 22, color: p.ink, family: "serif", align: "center" }),
    ]),
    fields: [
      f.text("eyebrow", "Opening line", "eyebrow", s.eyebrow, 40),
      f.multiline("names", "Names", "names", s.headline.join("\n"), 30, 2, { required: true }),
      f.text("subline", "Invitation line", "subline", s.subline, 46),
      { key: "date", label: "Date", type: "date", targets: [{ elementId: "date", property: "text" }], default: "2026-12-12", dateFormat: "full", required: true },
      f.text("venue", "Venue", "venue", venue, 40),
      f.text("time", "Time", "time", time, 24),
    ],
  };
}

function certificate(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const W = 848;
  return {
    document: doc(W, 600, physical, p.light, [
      rect("border", 20, 20, W - 40, 560, null, { stroke: p.primary, strokeWidth: 14 }),
      rect("border-inner", 44, 44, W - 88, 512, null, { stroke: p.accent, strokeWidth: 2 }),
      text("eyebrow", W / 2, 130, s.eyebrow, { size: 22, color: p.primary, weight: 700, spacing: 6, uppercase: true, align: "center" }),
      text("title", W / 2, 200, s.headline[0] ?? "", { size: 54, color: p.ink, family: "serif", align: "center", width: 700 }),
      text("presented", W / 2, 250, "is proudly presented to", { size: 20, color: p.ink, family: "serif", italic: true, align: "center" }),
      text("recipient", W / 2, 320, s.subline, { size: 48, color: p.primary, family: "serif", italic: true, align: "center", width: 700 }),
      rect("recipient-rule", W / 2 - 220, 340, 440, 2, p.accent),
      text("reason", W / 2, 385, s.details[0] ?? "", { size: 18, color: p.ink, align: "center", width: 640 }),
      rect("sign-left", 110, 490, 200, 2, p.ink),
      text("signatory", 210, 520, s.details[1] ?? "", { size: 16, color: p.ink, align: "center", width: 200 }),
      rect("sign-right", W - 310, 490, 200, 2, p.ink),
      text("date", W - 210, 520, "", { size: 16, color: p.ink, align: "center", width: 200 }),
      circle("seal", W / 2, 495, 48, p.accent),
      circle("seal-ring", W / 2, 495, 36, null, { stroke: p.light, strokeWidth: 3 }),
      text("seal-star", W / 2, 503, "★", { size: 26, color: p.light, align: "center", width: 60 }),
    ]),
    fields: [
      f.text("title", "Certificate title", "title", s.headline[0] ?? "", 26),
      f.text("recipient", "Recipient name", "recipient", s.subline, 30, { required: true }),
      f.text("reason", "Reason", "reason", s.details[0] ?? "", 70),
      f.text("signatory", "Signatory title", "signatory", s.details[1] ?? "", 24),
      { key: "date", label: "Date", type: "date", targets: [{ elementId: "date", property: "text" }], default: "2026-11-30", dateFormat: "long" },
      f.color("brand", "Border colour", [{ elementId: "border", property: "stroke" }, { elementId: "eyebrow", property: "color" }, { elementId: "recipient", property: "color" }], p.primary, SWATCHES),
    ],
  };
}

function social(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const S = 600;
  return {
    document: doc(S, S, physical, p.primary, [
      rect("bg", 0, 0, S, S, p.primary),
      circle("blob", 480, 480, 220, p.accent),
      rect("frame", 40, 40, S - 80, S - 80, null, { stroke: p.light, strokeWidth: 2, opacity: 0.5 }),
      text("eyebrow", 70, 120, s.eyebrow, { size: 20, color: p.accent, weight: 700, spacing: 4, uppercase: true }),
      text("headline", 70, 200, s.headline.join("\n"), { size: 62, color: p.light, weight: 800, gap: 66, lines: 2, width: 460 }),
      text("subline", 70, 338, s.subline, { size: 24, color: p.light, width: 460 }),
      rect("button", 70, 480, 210, 56, p.light, { radius: 28 }),
      text("cta", 175, 516, s.details[0] ?? "", { size: 22, color: p.ink, weight: 700, align: "center", width: 200 }),
    ]),
    fields: [
      f.text("eyebrow", "Small heading", "eyebrow", s.eyebrow, 26),
      f.multiline("headline", "Headline", "headline", s.headline.join("\n"), 24, 2, { required: true }),
      f.text("subline", "Supporting text", "subline", s.subline, 36),
      f.text("cta", "Button text", "cta", s.details[0] ?? "", 14),
      f.color("background", "Background colour", [{ elementId: "bg", property: "fill" }], p.primary, SWATCHES),
    ],
  };
}

function menu(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const W = 600;
  const items = s.details.map((d) => d.split("|"));
  const dishes = items.map(([n = ""]) => n).join("\n");
  const prices = items.map(([, pr = ""]) => pr).join("\n");
  return {
    document: doc(W, 848, physical, p.bg, [
      rect("header", 0, 0, W, 230, p.ink),
      text("eyebrow", W / 2, 80, s.eyebrow, { size: 18, color: p.accent, weight: 700, spacing: 6, uppercase: true, align: "center" }),
      text("name", W / 2, 150, s.headline.join(" "), { size: 58, color: p.light, family: "serif", align: "center", width: 560 }),
      text("tagline", W / 2, 195, s.subline, { size: 20, color: p.light, family: "serif", italic: true, align: "center" }),
      text("dishes", 56, 310, dishes, { size: 26, color: p.ink, weight: 700, gap: 78, lines: 6, width: 360 }),
      text("prices", W - 56, 310, prices, { size: 24, color: p.primary, weight: 700, gap: 78, lines: 6, align: "right", width: 140 }),
      ...Array.from({ length: 6 }, (_, i) => path(`rule-${i + 1}`, `M56 ${332 + i * 78} H${W - 56}`, null, { stroke: p.accent, strokeWidth: 1, strokeDasharray: "3 6" })),
    ]),
    fields: [
      f.text("name", "Restaurant name", "name", s.headline.join(" "), 18, { required: true }),
      f.text("tagline", "Tagline", "tagline", s.subline, 34),
      f.text("eyebrow", "Small heading", "eyebrow", s.eyebrow, 20),
      f.multiline("dishes", "Dishes (one per line)", "dishes", dishes, 160, 6),
      f.multiline("prices", "Prices (same order)", "prices", prices, 80, 6, { help: "One price per line, matching the dishes." }),
    ],
  };
}

function rollup(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const W = 400;
  const H = 940;
  return {
    document: doc(W, H, physical, p.light, [
      rect("hero", 0, 0, W, 420, p.primary),
      circle("disc", W, 420, 110, p.accent),
      text("eyebrow", 36, 90, s.eyebrow, { size: 16, color: p.accent, weight: 700, spacing: 3, uppercase: true, width: 330 }),
      text("headline", 36, 170, s.headline.join("\n"), { size: 52, color: p.light, weight: 800, gap: 56, lines: 3, width: 330 }),
      text("subline", 36, 580, s.subline, { size: 24, color: p.ink, weight: 700, width: 340 }),
      ...[0, 1, 2].map((i) => rect(`mark-${i + 1}`, 36, 616 + i * 66, 6, 40, p.accent)),
      text("points", 58, 644, s.details.join("\n"), { size: 20, color: p.ink, gap: 66, lines: 3, width: 320 }),
      rect("footer", 0, H - 90, W, 90, p.ink),
      text("website", W / 2, H - 38, "www.yourwebsite.co.ke", { size: 20, color: p.light, weight: 600, align: "center", width: 360 }),
    ]),
    fields: [
      f.text("eyebrow", "Small heading", "eyebrow", s.eyebrow, 26),
      f.multiline("headline", "Headline", "headline", s.headline.join("\n"), 30, 3, { required: true }),
      f.text("subline", "Tagline", "subline", s.subline, 30),
      f.multiline("points", "Key points (3 lines)", "points", s.details.join("\n"), 90, 3),
      f.text("website", "Website or phone", "website", "www.yourwebsite.co.ke", 30),
      f.color("brand", "Brand colour", [{ elementId: "hero", property: "fill" }], p.primary, SWATCHES),
    ],
  };
}

/** Square social post with a customer photo in a fixed frame. */
function photoPost(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  const S = 600;
  return {
    document: doc(S, S, physical, p.bg, [
      rect("bg", 0, 0, S, S, p.bg),
      rect("frame", 40, 40, S - 80, 360, p.light),
      {
        id: "photo",
        type: "image",
        x: 52,
        y: 52,
        width: S - 104,
        height: 336,
        src: "",
        fit: "cover",
        placeholder: "Add your photo",
      } as El,
      rect("band", 0, 430, S, 6, p.accent),
      text("eyebrow", 48, 478, s.eyebrow, { size: 18, color: p.accent, weight: 700, spacing: 4, uppercase: true, width: 504 }),
      text("headline", 48, 530, s.headline.join(" "), { size: 46, color: p.ink, weight: 800, width: 504 }),
      text("subline", 48, 568, s.subline, { size: 20, color: p.ink, width: 504 }),
    ]),
    fields: [
      { key: "photo", label: "Photo", type: "image", targets: [{ elementId: "photo", property: "src" }], default: "", help: "Zoom and drag the sliders to frame your photo." },
      f.text("eyebrow", "Small heading", "eyebrow", s.eyebrow, 26),
      f.text("headline", "Headline", "headline", s.headline.join(" "), 22, { required: true }),
      f.text("subline", "Message", "subline", s.subline, 46),
      f.color("background", "Background colour", [{ elementId: "bg", property: "fill" }], p.bg, ["#fff1f2", "#f0fdf4", "#eff6ff", "#fffbeb", "#171a20", "#f4f4f4"]),
    ],
  };
}

function eventPass(s: LayoutSpec, physical: Physical): DesignBundle {
  const p = s.palette;
  return {
    document: doc(850, 400, physical, p.ink, [
      rect("stub", 600, 0, 250, 400, p.accent),
      ...Array.from({ length: 9 }, (_, i) => circle(`perf-${i + 1}`, 600, 30 + i * 43, 7, p.ink)),
      text("eyebrow", 48, 80, s.eyebrow, { size: 18, color: p.accent, weight: 700, spacing: 4, uppercase: true }),
      text("headline", 48, 150, s.headline.join("\n"), { size: 54, color: p.light, weight: 800, gap: 60, lines: 2, width: 520 }),
      text("when", 48, 300, s.subline, { size: 22, color: p.light, width: 520 }),
      text("seat", 48, 340, s.details[0] ?? "", { size: 20, color: p.accent, weight: 600, width: 520 }),
      text("admit", 725, 110, "ADMIT", { size: 24, color: p.ink, weight: 800, align: "center", spacing: 4, width: 220 }),
      text("one", 725, 170, "ONE", { size: 56, color: p.ink, weight: 800, align: "center", width: 220 }),
      qr("qr", 670, 200, 110, "https://example.co.ke/tickets/000128", p.ink, p.accent),
      text("ticket-no", 725, 340, s.details[1] ?? "", { size: 16, color: p.ink, align: "center", width: 220 }),
    ]),
    fields: [
      f.text("eyebrow", "Pass type", "eyebrow", s.eyebrow, 20),
      f.multiline("headline", "Event name", "headline", s.headline.join("\n"), 26, 2, { required: true }),
      f.text("when", "Date, time & place", "when", s.subline, 44),
      f.text("seat", "Seat / table", "seat", s.details[0] ?? "", 30),
      f.text("ticket_no", "Ticket number", "ticket-no", s.details[1] ?? "", 20),
      f.qr("qr", "Ticket QR code", "qr", "https://example.co.ke/tickets/000128", { help: "Usually a link to verify the ticket." }),
    ],
  };
}

const layouts: Record<LayoutKind, (s: LayoutSpec, physical: Physical) => DesignBundle> = {
  poster,
  flyer,
  "business-card": businessCard,
  invitation,
  certificate,
  social,
  menu,
  rollup,
  "event-pass": eventPass,
  "photo-post": photoPost,
};

export function buildDesign(spec: LayoutSpec, physical: Physical): DesignBundle {
  return layouts[spec.kind](spec, physical);
}
