import { parseMarkedText, type CalendarElement, type DesignDocument, type DesignElement, type DesignPage, type QrElement, type TextElement } from "@pryntkit/design-schema";
type ImageElement = Extract<DesignElement, { type: "image" }>;
import qrcode from "qrcode-generator";

/**
 * The single SVG renderer used for live previews, catalog thumbnails and vector exports.
 * Input documents must already be schema-validated; every string is still escaped here.
 */

/**
 * Bundled open-licence fonts (Inter, Lora) come first so the browser preview, PNG/JPG and PDF
 * exports all use the same typefaces. System fonts are only fallbacks.
 */
export const FONT_STACKS: Record<TextElement["fontFamily"], string> = {
  sans: "Inter, 'Segoe UI', Arial, sans-serif",
  serif: "Lora, Georgia, 'Times New Roman', serif",
  display: "Inter, 'Segoe UI', Arial, sans-serif",
  arial: "Arial, 'Helvetica Neue', sans-serif",
  poppins: "Poppins, Inter, sans-serif",
  montserrat: "Montserrat, Inter, sans-serif",
  roboto: "Roboto, Arial, sans-serif",
  openSans: "'Open Sans', Arial, sans-serif",
  playfairDisplay: "'Playfair Display', Georgia, serif",
  merriweather: "Merriweather, Georgia, serif",
  oswald: "Oswald, 'Arial Narrow', sans-serif",
  dmSans: "'DM Sans', Inter, sans-serif",
  inter: "Inter, Arial, sans-serif",
  lato: "Lato, Arial, sans-serif",
  nunito: "Nunito, Arial, sans-serif",
  nunitoSans: "'Nunito Sans', Arial, sans-serif",
  raleway: "Raleway, Arial, sans-serif",
  workSans: "'Work Sans', Arial, sans-serif",
  sourceSans3: "'Source Sans 3', Arial, sans-serif",
  sourceSerif4: "'Source Serif 4', Georgia, serif",
  ubuntu: "Ubuntu, Arial, sans-serif",
  rubik: "Rubik, Arial, sans-serif",
  manrope: "Manrope, Arial, sans-serif",
  outfit: "Outfit, Arial, sans-serif",
  plusJakartaSans: "'Plus Jakarta Sans', Arial, sans-serif",
  spaceGrotesk: "'Space Grotesk', Arial, sans-serif",
  lexend: "Lexend, Arial, sans-serif",
  barlow: "Barlow, Arial, sans-serif",
  barlowCondensed: "'Barlow Condensed', 'Arial Narrow', sans-serif",
  titilliumWeb: "'Titillium Web', Arial, sans-serif",
  bebasNeue: "'Bebas Neue', Impact, sans-serif",
  anton: "Anton, Impact, sans-serif",
  teko: "Teko, 'Arial Narrow', sans-serif",
  archivo: "Archivo, Arial, sans-serif",
  archivoBlack: "'Archivo Black', Arial, sans-serif",
  bigShouldersDisplay: "'Big Shoulders Display', 'Arial Narrow', sans-serif",
  sairaCondensed: "'Saira Condensed', 'Arial Narrow', sans-serif",
  robotoCondensed: "'Roboto Condensed', 'Arial Narrow', sans-serif",
  fjallaOne: "'Fjalla One', 'Arial Narrow', sans-serif",
  leagueSpartan: "'League Spartan', Impact, sans-serif",
  archivoNarrow: "'Archivo Narrow', 'Arial Narrow', sans-serif",
  urbanist: "Urbanist, Arial, sans-serif",
  quicksand: "Quicksand, Arial, sans-serif",
  comfortaa: "Comfortaa, Arial, sans-serif",
  josefinSans: "'Josefin Sans', Arial, sans-serif",
  josefinSlab: "'Josefin Slab', Georgia, serif",
  cormorantGaramond: "'Cormorant Garamond', Georgia, serif",
  libreBaskerville: "'Libre Baskerville', Georgia, serif",
  bitter: "Bitter, Georgia, serif",
  crimsonText: "'Crimson Text', Georgia, serif",
  ebGaramond: "'EB Garamond', Georgia, serif",
  spectral: "Spectral, Georgia, serif",
  abrilFatface: "'Abril Fatface', Georgia, serif",
  caveat: "Caveat, cursive",
  dancingScript: "'Dancing Script', cursive",
  pacifico: "Pacifico, cursive",
  greatVibes: "'Great Vibes', cursive",
};

/** Lets an exporter pick an exact font face (e.g. PDF engines that only know bold/normal). */
export type FontResolver = (family: TextElement["fontFamily"], weight: number, italic: boolean) => string;

/** Approximate ascent used to place the first baseline inside a text box. */
export const ASCENT_RATIO = 0.8;

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, ""));

function commonAttrs(el: DesignElement): string {
  const parts: string[] = [];
  if (el.opacity !== undefined && el.opacity < 1) parts.push(`opacity="${num(el.opacity)}"`);
  if (el.blendMode && el.blendMode !== "normal") parts.push(`style="mix-blend-mode:${el.blendMode}"`);
  if (el.rotation) {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    parts.push(`transform="rotate(${num(el.rotation)} ${num(cx)} ${num(cy)})"`);
  }
  return parts.length ? ` ${parts.join(" ")}` : "";
}

function paint(fill: string | null | undefined, stroke?: string, strokeWidth?: number, dash?: string): string {
  let s = ` fill="${fill ? escapeXml(fill) : "none"}"`;
  if (stroke && (strokeWidth ?? 1) > 0) {
    s += ` stroke="${escapeXml(stroke)}" stroke-width="${num(strokeWidth ?? 1)}"`;
    if (dash) s += ` stroke-dasharray="${escapeXml(dash)}"`;
  }
  return s;
}

/** Aspect (height ÷ width) of each boxed-text cell. */
export const BOX_SHAPES = { square: 1, tall: 1.5 } as const;

/**
 * Cell geometry for boxed text: one fixed-size cell per character (spaces keep their slot but get no box).
 * Cells never resize with the text: fewer characters only change where the row sits (per `align`).
 */
export function boxedLayout(el: TextElement): { cellW: number; cellH: number; gap: number; lines: string[][] } | null {
  if (!el.boxes) return null;
  const cellW = el.fontSize * (1 + 2 * el.boxes.padding);
  const cellH = cellW * BOX_SHAPES[el.boxes.shape ?? "square"];
  const lines = (el.uppercase ? el.text.toUpperCase() : el.text).split("\n").map((l) => Array.from(l));
  return { cellW, cellH, gap: el.boxes.gap, lines };
}

const lineWidth = (n: number, cell: number, gap: number) => (n ? n * cell + (n - 1) * gap : 0);

/** Width/height a boxed text element needs for `chars` characters per line and `lines` lines. */
export function boxedSize(el: TextElement, chars: number, lines = 1): { width: number; height: number } | null {
  const l = boxedLayout(el);
  return l && { width: lineWidth(chars, l.cellW, l.gap), height: lineWidth(lines, l.cellH, l.gap) };
}

function renderBoxedText(el: TextElement, fontResolver?: FontResolver): string {
  const { cellW, cellH, gap, lines } = boxedLayout(el)!;
  const box = el.boxes!;
  const font = [
    `font-family="${escapeXml(fontResolver ? fontResolver(el.fontFamily, el.fontWeight, el.italic) : FONT_STACKS[el.fontFamily])}"`,
    `font-size="${num(el.fontSize)}"`,
    `font-weight="${el.fontWeight}"`,
    `fill="${escapeXml(el.color)}"`,
    `text-anchor="middle"`,
    el.italic ? `font-style="italic"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const rx = box.radius ? ` rx="${num(Math.min(box.radius, cellW / 2))}"` : "";
  const half = box.stroke ? box.strokeWidth / 2 : 0;
  const blockHeight = lines.length * cellH + Math.max(0, lines.length - 1) * gap;
  const verticalOffset = el.verticalAlign === "middle" ? (el.height - blockHeight) / 2 : el.verticalAlign === "bottom" ? el.height - blockHeight : 0;
  const boxes: string[] = [];
  const glyphs: string[] = [];
  lines.forEach((chars, li) => {
    const w = lineWidth(chars.length, cellW, gap);
    const startX = el.align === "center" ? el.x + (el.width - w) / 2 : el.align === "right" ? el.x + el.width - w : el.x;
    const top = el.y + verticalOffset + li * (cellH + gap);
    chars.forEach((ch, ci) => {
      if (!ch.trim()) return;
      const left = startX + ci * (cellW + gap);
      if (box.fill || box.stroke) {
        // The outline is drawn inside the cell so neighbouring boxes never overlap.
        boxes.push(
          `<rect x="${num(left + half)}" y="${num(top + half)}" width="${num(cellW - 2 * half)}" height="${num(cellH - 2 * half)}"${rx}${paint(box.fill, box.stroke ?? undefined, box.strokeWidth)}/>`,
        );
      }
      // Baseline placed so cap height (~0.72 em) is vertically centred in the cell.
      glyphs.push(`<text x="${num(left + cellW / 2)}" y="${num(top + cellH / 2 + el.fontSize * 0.36)}" ${font}>${escapeXml(ch)}</text>`);
    });
  });
  return `<g${commonAttrs(el)}>${boxes.join("")}${glyphs.join("")}</g>`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Month grid for a calendar element: weekday names in display order and one row per week
 * (null for blank cells before the 1st and after the last day). Computed in UTC, so every
 * renderer and server produces the same month regardless of time zone.
 */
export function calendarMonth(date: string, weekStart: CalendarElement["weekStart"] = "sunday"): {
  year: number;
  month: number;
  day: number;
  title: string;
  weekdays: string[];
  weeks: (number | null)[][];
} | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Number(m[3]);
  if (month > 11 || day < 1 || day > days) return null;
  const shift = weekStart === "monday" ? 1 : 0;
  const lead = (new Date(Date.UTC(year, month, 1)).getUTCDay() - shift + 7) % 7;
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const weekdays = Array.from({ length: 7 }, (_, i) => WEEKDAYS[(i + shift) % 7]!);
  return { year, month, day, title: `${MONTHS[month]} ${year}`, weekdays, weeks };
}

/** Heart outline fitted to a box, in absolute coordinates (stroke widths stay unscaled). */
function heartPath(x: number, y: number, w: number, h: number): string {
  const p = (px: number, py: number) => `${num(x + px * w)} ${num(y + py * h)}`;
  return `M${p(0.5, 0.97)}C${p(0.18, 0.74)} ${p(0, 0.55)} ${p(0, 0.33)}C${p(0, 0.13)} ${p(0.14, 0.02)} ${p(0.29, 0.02)}C${p(0.39, 0.02)} ${p(0.46, 0.08)} ${p(0.5, 0.17)}C${p(0.54, 0.08)} ${p(0.61, 0.02)} ${p(0.71, 0.02)}C${p(0.86, 0.02)} ${p(1, 0.13)} ${p(1, 0.33)}C${p(1, 0.55)} ${p(0.82, 0.74)} ${p(0.5, 0.97)}Z`;
}

function renderCalendar(el: CalendarElement, fontResolver?: FontResolver, ctx: RenderContext = {}): string {
  const family = escapeXml(fontResolver ? fontResolver(el.fontFamily, 400, false) : FONT_STACKS[el.fontFamily]);
  const bold = escapeXml(fontResolver ? fontResolver(el.fontFamily, 700, false) : FONT_STACKS[el.fontFamily]);
  const month = calendarMonth(el.date, el.weekStart);
  if (!month) {
    if (ctx.hidePlaceholders) return "";
    const size = Math.max(10, Math.min(el.width, el.height) / 10);
    return `<g${commonAttrs(el)}><rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" fill="none" stroke="${escapeXml(el.color)}" stroke-dasharray="6 6"/><text x="${num(el.x + el.width / 2)}" y="${num(el.y + el.height / 2 + size / 3)}" text-anchor="middle" font-family="${family}" font-size="${num(size)}" fill="${escapeXml(el.color)}">Pick a date</text></g>`;
  }
  const up = (s: string) => (el.uppercase ? s.toUpperCase() : s);
  const cellW = el.width / 7;
  // Share of the height: heading ≈ 1.1 rows, weekday names ≈ 0.45 rows, then the weeks.
  const titleShare = el.titleColor ? 1.1 : 0;
  const weekdayShare = el.weekdayColor ? 0.45 : 0;
  const unit = el.height / (titleShare + weekdayShare + month.weeks.length);
  const titleH = titleShare * unit;
  const weekdayH = weekdayShare * unit;
  const cellH = unit;
  const gridTop = el.y + titleH + weekdayH;
  const out: string[] = [];

  if (el.titleColor) {
    const size = Math.min(titleH * 0.55, el.width / 9);
    out.push(`<text x="${num(el.x + el.width / 2)}" y="${num(el.y + titleH * 0.5 + size * 0.36)}" text-anchor="middle" font-family="${bold}" font-size="${num(size)}" font-weight="700" fill="${escapeXml(el.titleColor)}">${escapeXml(up(month.title))}</text>`);
  }
  if (el.weekdayColor) {
    // Full names when they fit, otherwise three letters (or one on very narrow cells).
    const size = Math.min(weekdayH * 0.6, cellW * 0.22);
    const names = month.weekdays.map((d) => (cellW > size * 8.5 ? d : cellW > size * 2.4 ? d.slice(0, 3) : d.slice(0, 1)));
    names.forEach((d, i) =>
      out.push(`<text x="${num(el.x + cellW * (i + 0.5))}" y="${num(el.y + titleH + weekdayH * 0.5 + size * 0.36)}" text-anchor="middle" font-family="${family}" font-size="${num(size)}" fill="${escapeXml(el.weekdayColor!)}">${escapeXml(up(d))}</text>`),
    );
  }
  if (el.gridColor && el.gridWidth > 0) {
    // Only days get a cell (blank slots before the 1st and after the last day stay open).
    const cells: string[] = [];
    month.weeks.forEach((week, r) =>
      week.forEach((d, c) => {
        if (d !== null) cells.push(`M${num(el.x + c * cellW)} ${num(gridTop + r * cellH)}h${num(cellW)}v${num(cellH)}h${num(-cellW)}z`);
      }),
    );
    out.push(`<path d="${cells.join("")}" fill="none" stroke="${escapeXml(el.gridColor)}" stroke-width="${num(el.gridWidth)}" stroke-linejoin="miter"/>`);
  }

  const numSize = Math.min(cellW, cellH) * 0.42;
  month.weeks.forEach((week, r) =>
    week.forEach((d, c) => {
      if (d === null) return;
      const cx = el.x + cellW * (c + 0.5);
      const cy = gridTop + cellH * (r + 0.5);
      const marked = d === month.day && el.marker !== "none";
      let fill = el.color;
      if (marked) {
        const s = Math.min(cellW, cellH) * 0.86;
        const stroke = Math.max(1, s * 0.07);
        const paintAttr = el.markerFilled ? ` fill="${escapeXml(el.markerColor)}"` : ` fill="none" stroke="${escapeXml(el.markerColor)}" stroke-width="${num(stroke)}"`;
        if (el.marker === "heart") out.push(`<path d="${heartPath(cx - s / 2, cy - s / 2, s, s)}"${paintAttr} stroke-linejoin="round"/>`);
        else if (el.marker === "circle") out.push(`<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(s / 2)}"${paintAttr}/>`);
        else out.push(`<rect x="${num(cx - s / 2)}" y="${num(cy - s / 2)}" width="${num(s)}" height="${num(s)}" rx="${num(s * 0.12)}"${paintAttr}/>`);
        fill = el.markerFilled ? el.markerTextColor : el.markerColor;
      }
      // Hearts are top-heavy, so the number sits a little higher to look centred.
      const dy = marked && el.marker === "heart" ? -numSize * 0.08 : 0;
      out.push(`<text x="${num(cx)}" y="${num(cy + dy + numSize * 0.36)}" text-anchor="middle" font-family="${marked ? bold : family}" font-size="${num(numSize)}"${marked ? ` font-weight="700"` : ""} fill="${escapeXml(fill)}">${d}</text>`);
    }),
  );
  return `<g${commonAttrs(el)}>${out.join("")}</g>`;
}

function approximateTextWidth(text: string, el: TextElement): number {
  const weightFactor = el.fontWeight >= 700 ? 1.04 : 1;
  const glyphUnits = Array.from(text).reduce((total, ch) => {
    if (/\s/.test(ch)) return total + 0.3;
    if (/[ilI1|.,:;'!]/.test(ch)) return total + 0.3;
    if (/[mwMW@%&]/.test(ch)) return total + 0.82;
    if (/[A-Z0-9]/.test(ch)) return total + 0.62;
    if (/[\u2e80-\uffff]/.test(ch)) return total + 1;
    return total + 0.52;
  }, 0);
  return glyphUnits * el.fontSize * weightFactor + Math.max(0, Array.from(text).length - 1) * el.letterSpacing;
}

/** Wrap each paragraph to the element bounds; long unbroken words are split at character edges. */
function wrappedTextLines(text: string, el: TextElement): string[] {
  const maxWidth = Math.max(1, el.width * 0.97);
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (approximateTextWidth(candidate, el) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      let part = "";
      for (const char of Array.from(word)) {
        if (part && approximateTextWidth(part + char, el) > maxWidth) {
          lines.push(part);
          part = char;
        } else {
          part += char;
        }
      }
      line = part;
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}

/** Find the largest font size that fits the text's current wrapped line count in its box. */
function flexFontSize(el: TextElement, text: string): number {
  if (!el.flexText || el.boxes || !text.trim()) return el.fontSize;
  const largestInlineScale = Math.max(1, ...(el.textSpanStyles ?? []).map((span) => (span.fontSize ?? el.fontSize) / el.fontSize));
  let low = 1;
  let high = 600;
  for (let attempt = 0; attempt < 24; attempt++) {
    const size = (low + high) / 2;
    const measuredSize = size * largestInlineScale;
    const candidate = { ...el, fontSize: measuredSize };
    const lines = wrappedTextLines(text, candidate);
    const height = measuredSize * (1 + Math.max(0, lines.length - 1) * el.lineHeight);
    if (height <= el.height && lines.every((line) => approximateTextWidth(line, candidate) <= el.width)) low = size;
    else high = size;
  }
  return Math.max(1, low);
}

function scaleSectionElement(el: DesignElement, factor: number, cx: number, cy: number): DesignElement {
  const scaled = {
    ...el,
    x: cx + (el.x - cx) * factor,
    y: cy + (el.y - cy) * factor,
    width: el.width * factor,
    height: el.height * factor,
  } as DesignElement;
  if (scaled.type === "text") {
    scaled.fontSize *= factor;
    scaled.letterSpacing *= factor;
    scaled.textSpanStyles = scaled.textSpanStyles?.map((span) => span.fontSize ? { ...span, fontSize: span.fontSize * factor } : span);
    if (scaled.boxes) scaled.boxes = { ...scaled.boxes, strokeWidth: scaled.boxes.strokeWidth * factor, gap: scaled.boxes.gap * factor, radius: scaled.boxes.radius * factor };
  } else if (scaled.type === "rect" || scaled.type === "ellipse" || scaled.type === "path") {
    if (scaled.strokeWidth !== undefined) scaled.strokeWidth *= factor;
    if (scaled.type === "rect" && scaled.radius !== undefined) scaled.radius *= factor;
  } else if (scaled.type === "image") {
    if (scaled.frameStrokeWidth !== undefined) scaled.frameStrokeWidth *= factor;
    if (scaled.clip?.shape === "rect") scaled.clip.radius *= factor;
  } else if (scaled.type === "calendar") {
    scaled.gridWidth *= factor;
  }
  return scaled;
}

/** Fit all selected layers together into the saved section area based on edited text length. */
function fitResponsiveSections(page: DesignPage): DesignElement[] {
  const elements = page.elements.map((element) => structuredClone(element));
  for (const section of page.sections ?? []) {
    const members = elements.filter((element) => section.elementIds.includes(element.id));
    if (!members.length) continue;
    const left = Math.min(...members.map((element) => element.x));
    const top = Math.min(...members.map((element) => element.y));
    const right = Math.max(...members.map((element) => element.x + element.width));
    const bottom = Math.max(...members.map((element) => element.y + element.height));
    const contentWidth = Math.max(1, right - left);
    const contentHeight = Math.max(1, bottom - top);
    const centerX = (left + right) / 2;
    const centerY = (top + bottom) / 2;
    const editableText = members.filter((element): element is TextElement => element.type === "text" && section.textElementIds.includes(element.id));
    const currentTextMetrics = editableText.reduce((sum, element) => {
      const text = parseMarkedText(element.semicolonNewLines ? element.text.replace(/;/g, "\n") : element.text, element.textSpanStyles ?? []).text;
      const lineCount = text.split("\n").filter((line) => line.trim()).length || 1;
      return { characters: sum.characters + text.replace(/\s/g, "").length, lines: sum.lines + lineCount };
    }, { characters: 0, lines: 0 });
    const characterScale = currentTextMetrics.characters > 0 ? section.referenceCharacters / currentTextMetrics.characters : 1;
    const lineScale = section.referenceLines ? section.referenceLines / Math.max(1, currentTextMetrics.lines) : 1;
    const contentScale = Math.min(characterScale, lineScale);
    const maxFit = Math.min(section.width / contentWidth, section.height / contentHeight);
    const factor = Math.max(0.01, Math.min(maxFit, contentScale));
    if (!Number.isFinite(factor) || Math.abs(factor - 1) < 0.001) continue;
    const ids = new Set(section.elementIds);
    for (let i = 0; i < elements.length; i++) if (ids.has(elements[i]!.id)) elements[i] = scaleSectionElement(elements[i]!, factor, centerX, centerY);
  }
  return elements;
}

function renderText(el: TextElement, clipId: string, fontResolver?: FontResolver, linkedFontSize?: number, sectionFontSize?: number): string {
  if (el.boxes) return renderBoxedText(el, fontResolver);
  const sourceText = el.semicolonNewLines ? el.text.replace(/;/g, "\n") : el.text;
  const marked = parseMarkedText(sourceText, el.textSpanStyles ?? []);
  const displayText = el.uppercase ? marked.text.toUpperCase() : marked.text;
  const renderElement = { ...el, fontSize: sectionFontSize ?? linkedFontSize ?? flexFontSize(el, displayText) };
  const lines = wrappedTextLines(displayText, renderElement);
  const anchor = el.align === "center" ? "middle" : el.align === "right" ? "end" : "start";
  const x = el.align === "center" ? el.x + el.width / 2 : el.align === "right" ? el.x + el.width : el.x;
  const lineGap = renderElement.fontSize * el.lineHeight;
  const blockHeight = renderElement.fontSize + Math.max(0, lines.length - 1) * lineGap;
  const verticalOffset = el.verticalAlign === "middle" ? (el.height - blockHeight) / 2 : el.verticalAlign === "bottom" ? el.height - blockHeight : 0;
  const firstBaseline = el.y + verticalOffset + renderElement.fontSize * ASCENT_RATIO;
  const attrs = [
    `x="${num(x)}"`,
    `y="${num(firstBaseline)}"`,
    `font-family="${escapeXml(fontResolver ? fontResolver(el.fontFamily, el.fontWeight, el.italic) : FONT_STACKS[el.fontFamily])}"`,
    `font-size="${num(renderElement.fontSize)}"`,
    `font-weight="${el.fontWeight}"`,
    `fill="${escapeXml(el.color)}"`,
    `text-anchor="${anchor}"`,
    el.italic ? `font-style="italic"` : "",
    el.letterSpacing ? `letter-spacing="${num(el.letterSpacing)}"` : "",
    `xml:space="preserve"`,
  ]
    .filter(Boolean)
    .join(" ");
  let searchFrom = 0;
  const tspans = lines.map((line, i) => {
    const foundAt = displayText.indexOf(line, searchFrom);
    const start = foundAt >= 0 ? foundAt : searchFrom;
    searchFrom = start + line.length;
    const fragments: Array<{ text: string; style: { color?: string; fontSize?: number; fontWeight?: number; italic?: boolean } }> = [];
    for (let offset = 0; offset < line.length;) {
      const code = line.codePointAt(offset)!;
      const char = String.fromCodePoint(code);
      const position = start + offset;
      const style: { color?: string; fontSize?: number; fontWeight?: number; italic?: boolean } = {};
      for (const span of marked.spans) {
        if (span.start <= position && position < span.end) {
          if (span.color) style.color = span.color;
          if (span.fontSize) style.fontSize = span.fontSize * (renderElement.fontSize / el.fontSize);
          if (span.fontWeight) style.fontWeight = span.fontWeight;
          if (span.italic !== undefined) style.italic = span.italic;
        }
      }
      const last = fragments[fragments.length - 1];
      if (last && last.style.color === style.color && last.style.fontSize === style.fontSize && last.style.fontWeight === style.fontWeight && last.style.italic === style.italic) last.text += char;
      else fragments.push({ text: char, style });
      offset += char.length;
    }
    const content = fragments.map(({ text, style }) => {
      const attrs = [style.color ? `fill="${escapeXml(style.color)}"` : "", style.fontSize ? `font-size="${num(style.fontSize)}"` : "", style.fontWeight ? `font-weight="${style.fontWeight}"` : "", style.italic !== undefined ? `font-style="${style.italic ? "italic" : "normal"}"` : ""].filter(Boolean).join(" ");
      return attrs ? `<tspan ${attrs}>${escapeXml(text)}</tspan>` : escapeXml(text);
    }).join("");
    return `<tspan x="${num(x)}"${i === 0 ? "" : ` dy="${num(lineGap)}"`}>${content}</tspan>`;
  }).join("");
  const safeId = el.id.replace(/[^a-zA-Z0-9_-]/g, "-");
  const textClipId = `${clipId}-text-${safeId}`;
  return `<defs><clipPath id="${textClipId}" clipPathUnits="userSpaceOnUse"><rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}"/></clipPath></defs><g${commonAttrs(el)} clip-path="url(#${textClipId})"><text ${attrs}>${tspans}</text></g>`;
}

/** QR code as merged vector rectangles (one path), never a raster image. */
export function qrPath(content: string, errorCorrection: QrElement["errorCorrection"]): { d: string; modules: number } {
  const qr = qrcode(0, errorCorrection);
  // Encode as UTF-8 bytes via a byte-per-char string (the library's default byte conversion).
  const bytes = new TextEncoder().encode(content);
  qr.addData(String.fromCharCode(...bytes), "Byte");
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.isDark(r, c)) c++;
      d += `M${start} ${r}h${c - start}v1h${start - c}z`;
    }
  }
  return { d, modules: n };
}

function renderQr(el: QrElement): string {
  if (!el.content.trim()) {
    // Empty optional QR: draw a neutral placeholder box in previews.
    return `<rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" fill="none" stroke="${escapeXml(el.foreground)}" stroke-dasharray="4 4"${commonAttrs(el)}/>`;
  }
  const { d, modules } = qrPath(el.content, el.errorCorrection);
  const total = modules + el.quietZone * 2;
  const size = Math.min(el.width, el.height);
  const scale = size / total;
  const ox = el.x + (el.width - size) / 2;
  const oy = el.y + (el.height - size) / 2;
  const bg = el.background
    ? `<rect x="${num(ox)}" y="${num(oy)}" width="${num(size)}" height="${num(size)}" fill="${escapeXml(el.background)}"/>`
    : "";
  return `<g${commonAttrs(el)}>${bg}<path transform="translate(${num(ox + el.quietZone * scale)} ${num(oy + el.quietZone * scale)}) scale(${num(scale)})" d="${d}" fill="${escapeXml(el.foreground)}" shape-rendering="crispEdges"/></g>`;
}

/**
 * Print bleed: unrotated rectangles that touch a trim edge are extended into the bleed so
 * colour runs off the page after cutting (no white or background slivers at the edges).
 */
export function extendToBleed<T extends DesignElement>(el: T, canvas: { width: number; height: number }, bleed: number): T {
  if (bleed <= 0 || el.type !== "rect" || el.rotation) return el;
  const eps = 0.01;
  let { x, y, width, height } = el;
  if (x <= eps) {
    width += x + bleed;
    x = -bleed;
  }
  if (y <= eps) {
    height += y + bleed;
    y = -bleed;
  }
  if (x + width >= canvas.width - eps) width = canvas.width + bleed - x;
  if (y + height >= canvas.height - eps) height = canvas.height + bleed - y;
  return { ...el, x, y, width, height };
}

function renderElement(el: DesignElement, clipId: string, fontResolver?: FontResolver, ctx: RenderContext = {}): string {
  if (el.visible === false) return "";
  switch (el.type) {
    case "rect":
      return `<rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}"${el.radius ? ` rx="${num(el.radius)}"` : ""}${paint(el.fill, el.stroke, el.strokeWidth, el.strokeDasharray)}${commonAttrs(el)}/>`;
    case "ellipse":
      return `<ellipse cx="${num(el.x + el.width / 2)}" cy="${num(el.y + el.height / 2)}" rx="${num(el.width / 2)}" ry="${num(el.height / 2)}"${paint(el.fill, el.stroke, el.strokeWidth)}${commonAttrs(el)}/>`;
    case "path": {
      const scale = el.view ? ` scale(${num(el.width / el.view.width)} ${num(el.height / el.view.height)})` : "";
      const round = el.rounded ? ` stroke-linecap="round" stroke-linejoin="round"` : "";
      // Rotation wraps the path in a group so it turns about the element's centre, not the scaled origin.
      const path = `<path transform="translate(${num(el.x)} ${num(el.y)})${scale}" d="${escapeXml(el.d)}"${paint(el.fill, el.stroke, el.strokeWidth, el.strokeDasharray)}${round}/>`;
      const attrs = commonAttrs(el);
      return attrs ? `<g${attrs}>${path}</g>` : path;
    }
    case "text":
      return renderText(el, clipId, fontResolver, ctx.linkedFontSize, ctx.sectionFontSize);
    case "qr":
      return renderQr(el);
    case "image":
      return renderImage(el, clipId, ctx);
    case "calendar":
      return renderCalendar(el, fontResolver, ctx);
  }
}

/** Upload references ("upload:<id>") must be resolved by the caller (URL for previews, data URI for exports). */
export type ImageResolver = (src: string) => string | null;

interface RenderContext {
  imageResolver?: ImageResolver;
  hidePlaceholders?: boolean;
  linkedFontSize?: number;
  sectionFontSize?: number;
}

/** The frame's outline shape (rectangle, ellipse or stretched path) with the given paint attributes. */
function frameShape(el: ImageElement, attrs: string): string {
  const c = el.clip;
  if (c?.shape === "ellipse") {
    return `<ellipse cx="${num(el.x + el.width / 2)}" cy="${num(el.y + el.height / 2)}" rx="${num(el.width / 2)}" ry="${num(el.height / 2)}"${attrs}/>`;
  }
  if (c?.shape === "path") {
    const sx = el.width / c.viewWidth;
    const sy = el.height / c.viewHeight;
    return `<path transform="translate(${num(el.x)} ${num(el.y)}) scale(${num(sx)} ${num(sy)})" d="${escapeXml(c.d)}"${attrs}/>`;
  }
  const rx = c?.shape === "rect" && c.radius ? ` rx="${num(Math.min(c.radius, el.width / 2, el.height / 2))}"` : "";
  return `<rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}"${rx}${attrs}/>`;
}

/** Outline on top of a shaped frame; path strokes are divided by the stretch so they keep their width. */
function frameOutline(el: ImageElement): string {
  if (!el.frameStroke || !el.frameStrokeWidth) return "";
  const c = el.clip;
  const scale = c?.shape === "path" ? Math.sqrt((el.width / c.viewWidth) * (el.height / c.viewHeight)) : 1;
  return frameShape(el, ` fill="none" stroke="${escapeXml(el.frameStroke)}" stroke-width="${num(el.frameStrokeWidth / scale)}"`);
}

function renderImage(el: ImageElement, clipId: string, ctx: RenderContext): string {
  const id = escapeXml(`${clipId}-${el.id}`);
  const clip = `<clipPath id="${id}">${frameShape(el, "")}</clipPath>`;
  const isUpload = el.src.startsWith("upload:");
  const href = el.src ? (ctx.imageResolver ? ctx.imageResolver(el.src) : isUpload ? null : el.src) : null;

  if (!href) {
    if (ctx.hidePlaceholders) return "";
    const label = escapeXml(el.placeholder ?? "Add a photo");
    const size = Math.max(10, Math.min(el.width, el.height) / 9);
    return `<g${commonAttrs(el)}>${frameShape(el, ` fill="#e2e3e3"`)}${frameOutline(el)}<text x="${num(el.x + el.width / 2)}" y="${num(el.y + el.height / 2 + size / 3)}" text-anchor="middle" font-family="${escapeXml(FONT_STACKS.sans)}" font-size="${num(size)}" fill="#5c5e62">${label}</text></g>`;
  }

  const crop = el.crop ?? { zoom: 1, x: 0, y: 0, rotate: 0, flipX: false };
  const sideways = crop.rotate === 90 || crop.rotate === 270;
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;

  // Displayed size (after rotation) of the photo inside the frame.
  let shownW: number;
  let shownH: number;
  let par: string;
  if (crop.aspect) {
    // Known proportions: fit exactly (cover or contain), so panning can reach every edge.
    const imgAspect = sideways ? 1 / crop.aspect : crop.aspect;
    const frameAspect = el.width / el.height;
    const fillWidth = el.fit === "cover" ? imgAspect < frameAspect : imgAspect > frameAspect;
    shownW = fillWidth ? el.width : el.height * imgAspect;
    shownH = fillWidth ? el.width / imgAspect : el.height;
    par = "none";
  } else {
    shownW = el.width;
    shownH = el.height;
    par = el.fit === "cover" ? "xMidYMid slice" : "xMidYMid meet";
  }
  shownW *= crop.zoom;
  shownH *= crop.zoom;

  // Pan within the overflow: -1 shows the left/top edge, 1 the right/bottom edge.
  const px = cx - ((shownW - el.width) / 2) * crop.x;
  const py = cy - ((shownH - el.height) / 2) * crop.y;
  // The <image> is drawn unrotated, so swap its box when the photo is turned sideways.
  const w = sideways ? shownH : shownW;
  const h = sideways ? shownW : shownH;
  const transforms = [
    `translate(${num(px)} ${num(py)})`,
    crop.rotate ? `rotate(${crop.rotate})` : "",
    crop.flipX ? "scale(-1 1)" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `${clip}<g clip-path="url(#${id})"${commonAttrs(el)}><image href="${escapeXml(href)}" x="${num(-w / 2)}" y="${num(-h / 2)}" width="${num(w)}" height="${num(h)}" preserveAspectRatio="${par}" transform="${transforms}"/></g>${frameOutline(el) ? `<g${commonAttrs(el)}>${frameOutline(el)}</g>` : ""}`;
}

export interface RenderOptions {
  /** Zero-based page index (default 0). */
  page?: number;
  /** Size the SVG in physical units (e.g. width="210mm") for print/export. */
  physicalSize?: boolean;
  /** Extend the artboard by the document's bleed on every side (print export). */
  withBleed?: boolean;
  /** Overlay a repeating watermark (protected previews only). */
  watermark?: string;
  /** Override font-family values (used by the PDF exporter). */
  fontResolver?: FontResolver;
  /** Exact output size in pixels (raster exports); takes precedence over physicalSize. */
  outputSize?: { width: number; height: number };
  /** Maps image sources (e.g. "upload:<id>") to a URL or data URI. Unresolved uploads render as placeholders. */
  imageResolver?: ImageResolver;
  /** Exports: omit "Add a photo" placeholders for empty optional images. */
  hidePlaceholders?: boolean;
  /** Builder editing view keeps source layer coordinates aligned to selection handles. */
  fitSections?: boolean;
}

function watermarkLayer(text: string, w: number, h: number): string {
  const size = Math.max(w, h) / 22;
  const rows: string[] = [];
  for (let y = -h; y < h * 2; y += size * 5) {
    for (let x = -w; x < w * 2; x += size * text.length * 0.9) {
      rows.push(`<text x="${num(x)}" y="${num(y)}">${escapeXml(text)}</text>`);
    }
  }
  return `<g transform="rotate(-30 ${num(w / 2)} ${num(h / 2)})" font-family="Arial, sans-serif" font-size="${num(size)}" font-weight="700" fill="#000000" fill-opacity="0.12" pointer-events="none">${rows.join("")}</g>`;
}

export function renderSvg(doc: DesignDocument, options: RenderOptions = {}): string {
  const pageIndex = options.page ?? 0;
  const page: DesignPage | undefined = doc.pages[pageIndex];
  if (!page) throw new RangeError(`Page ${pageIndex} does not exist`);

  const { width: W, height: H } = doc.canvas;
  const unitsPerPhysical = W / doc.physical.width;
  const bleed = options.withBleed ? doc.bleed * unitsPerPhysical : 0;
  const vb = `${num(-bleed)} ${num(-bleed)} ${num(W + bleed * 2)} ${num(H + bleed * 2)}`;

  const size = options.outputSize
    ? `width="${options.outputSize.width}" height="${options.outputSize.height}" preserveAspectRatio="none"`
    : options.physicalSize
    ? `width="${num(doc.physical.width + (options.withBleed ? doc.bleed * 2 : 0))}${doc.physical.unit}" height="${num(doc.physical.height + (options.withBleed ? doc.bleed * 2 : 0))}${doc.physical.unit}"`
    : `width="${num(W + bleed * 2)}" height="${num(H + bleed * 2)}"`;

  const clipId = `c${pageIndex}`;
  // Page 1 is the master for repeating footer layers. Header layers stay on page 1 unless
  // explicitly marked for repetition. Page-number tokens resolve per output page.
  const pageElementsForRender = (target: DesignPage) => options.fitSections === false ? target.elements : fitResponsiveSections(target);
  const fittedPages = doc.pages.map(pageElementsForRender);
  const pageElements = pageIndex === 0
    ? fittedPages[pageIndex]!
    : [...fittedPages[pageIndex]!, ...fittedPages[0]!.filter((el) => el.repeatOnPages)];
  const linkedFontSizes = new Map<string, number>();
  for (const linked of doc.pages.flatMap((item) => item.elements).filter((item): item is TextElement => item.type === "text" && !!item.linkedTextGroup && item.flexText === true)) {
    const text = linked.semicolonNewLines ? linked.text.replace(/;/g, "\n") : linked.text;
    const size = flexFontSize(linked, text);
    const previous = linkedFontSizes.get(linked.linkedTextGroup!);
    linkedFontSizes.set(linked.linkedTextGroup!, previous === undefined ? size : Math.min(previous, size));
  }
  const sectionFontSizes = new Map<string, number>();
  if (options.fitSections !== false) {
    doc.pages.forEach((sourcePage, sourcePageIndex) => {
      for (const section of sourcePage.sections ?? []) {
        const candidates = fittedPages[sourcePageIndex]!.filter((element): element is TextElement => element.type === "text" && section.textElementIds.includes(element.id));
        if (!candidates.length) continue;
        const commonSize = Math.min(...candidates.map((element) => {
          const sourceText = element.semicolonNewLines ? element.text.replace(/;/g, "\n") : element.text;
          const marked = parseMarkedText(sourceText, element.textSpanStyles ?? []);
          return flexFontSize({ ...element, flexText: true }, element.uppercase ? marked.text.toUpperCase() : marked.text);
        }));
        for (const element of candidates) sectionFontSizes.set(element.id, commonSize);
      }
    });
  }
  const body = pageElements.map((source) => {
    const el = source.type === "text" && (source.text.includes("{{page}}") || source.text.includes("{{pages}}"))
      ? { ...source, text: source.text.replaceAll("{{page}}", String(pageIndex + 1)).replaceAll("{{pages}}", String(doc.pages.length)) }
      : source;
    return renderElement(extendToBleed(el, doc.canvas, bleed), clipId, options.fontResolver, { imageResolver: options.imageResolver, hidePlaceholders: options.hidePlaceholders, linkedFontSize: el.type === "text" && el.linkedTextGroup ? linkedFontSizes.get(el.linkedTextGroup) : undefined, sectionFontSize: el.type === "text" ? sectionFontSizes.get(el.id) : undefined });
  }).join("");
  const background = `<rect x="${num(-bleed)}" y="${num(-bleed)}" width="${num(W + bleed * 2)}" height="${num(H + bleed * 2)}" fill="${escapeXml(page.background)}"/>`;
  // Clip artwork to the artboard (plus bleed) so off-canvas shapes never show.
  const frame = `<clipPath id="${clipId}-frame"><rect x="${num(-bleed)}" y="${num(-bleed)}" width="${num(W + bleed * 2)}" height="${num(H + bleed * 2)}"/></clipPath>`;
  const watermark = options.watermark ? watermarkLayer(options.watermark, W, H) : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" ${size}>${frame}<g clip-path="url(#${clipId}-frame)">${background}${body}${watermark}</g></svg>\n`;
}

export interface TextWarning {
  elementId: string;
  kind: "too_wide" | "too_tall";
}

/**
 * Heuristic overflow check (average glyph width). Used to warn customers in the editor;
 * the export pipeline will replace this with real font metrics.
 */
export function textWarnings(doc: DesignDocument, pageIndex?: number): TextWarning[] {
  const pages = pageIndex === undefined ? doc.pages : [doc.pages[pageIndex]].filter(Boolean);
  const warnings: TextWarning[] = [];
  for (const page of pages as DesignPage[]) {
    for (const el of page.elements) {
      if (el.type !== "text" || el.visible === false) continue;
      const boxed = boxedLayout(el);
      if (boxed) {
        const widest = Math.max(...boxed.lines.map((l) => lineWidth(l.length, boxed.cellW, boxed.gap)));
        if (widest > el.width * 1.02) warnings.push({ elementId: el.id, kind: "too_wide" });
        if (lineWidth(boxed.lines.length, boxed.cellH, boxed.gap) > el.height * 1.05) warnings.push({ elementId: el.id, kind: "too_tall" });
        continue;
      }
      const sourceText = el.semicolonNewLines ? el.text.replace(/;/g, "\n") : el.text;
      const marked = parseMarkedText(sourceText, el.textSpanStyles ?? []);
      const displayText = el.uppercase ? marked.text.toUpperCase() : marked.text;
      const measureEl = { ...el, fontSize: flexFontSize(el, displayText) };
      const lines = wrappedTextLines(displayText, measureEl);
      const widest = Math.max(...lines.map((line) => approximateTextWidth(line, measureEl)));
      if (widest > el.width * 1.05) warnings.push({ elementId: el.id, kind: "too_wide" });
      const height = measureEl.fontSize * (1 + (lines.length - 1) * el.lineHeight);
      if (height > el.height * 1.1) warnings.push({ elementId: el.id, kind: "too_tall" });
    }
  }
  return warnings;
}
