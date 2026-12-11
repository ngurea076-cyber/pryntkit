/**
 * Design downloads, generated in the browser (the hosting has no Node exporter).
 * A port of the old packages/exporter: same sizes, DPI limits, bleed and crop marks.
 *
 * - PNG / JPG: the renderer's SVG drawn onto a canvas, with the bundled fonts and every image
 *   embedded as data URLs (an SVG drawn as an image cannot load anything external).
 * - PDF: vector, exact physical size, fonts embedded (jsPDF + svg2pdf.js).
 * - SVG: the renderer's output as-is.
 */
import type { DesignDocument, DesignElement, TextElement } from "@pryntkit/design-schema";
import { renderSvg } from "@pryntkit/renderer";
import { zipSync } from "fflate";
import { API_BASE } from "./api";

const MM_PER_INCH = 25.4;
const PT_PER_MM = 72 / MM_PER_INCH;
/** Raster safety limit (~40 megapixels) so very large banners can't exhaust memory. */
export const MAX_RASTER_PIXELS = 64_000_000;
const SLUG_MM = 10;

// ── Fonts ────────────────────────────────────────────────────────

const FONT_FILES = [
  "Inter_400Regular", "Inter_400Regular_Italic", "Inter_500Medium", "Inter_600SemiBold", "Inter_700Bold", "Inter_800ExtraBold",
  "Lora_400Regular", "Lora_400Regular_Italic", "Lora_700Bold", "Lora_700Bold_Italic",
] as const;
const GOOGLE_FONTS: Partial<Record<TextElement["fontFamily"], string>> = {
  poppins: "Poppins", montserrat: "Montserrat", roboto: "Roboto", openSans: "Open Sans",
  playfairDisplay: "Playfair Display", merriweather: "Merriweather", oswald: "Oswald", dmSans: "DM Sans",
  inter: "Inter", lato: "Lato", nunito: "Nunito", nunitoSans: "Nunito Sans", raleway: "Raleway", workSans: "Work Sans",
  sourceSans3: "Source Sans 3", sourceSerif4: "Source Serif 4", ubuntu: "Ubuntu", rubik: "Rubik", manrope: "Manrope", outfit: "Outfit",
  plusJakartaSans: "Plus Jakarta Sans", spaceGrotesk: "Space Grotesk", lexend: "Lexend", barlow: "Barlow", barlowCondensed: "Barlow Condensed",
  titilliumWeb: "Titillium Web", bebasNeue: "Bebas Neue", anton: "Anton", teko: "Teko", archivo: "Archivo", archivoBlack: "Archivo Black",
  bigShouldersDisplay: "Big Shoulders Display", sairaCondensed: "Saira Condensed", robotoCondensed: "Roboto Condensed", fjallaOne: "Fjalla One", leagueSpartan: "League Spartan", archivoNarrow: "Archivo Narrow",
  urbanist: "Urbanist", quicksand: "Quicksand", comfortaa: "Comfortaa", josefinSans: "Josefin Sans", josefinSlab: "Josefin Slab",
  cormorantGaramond: "Cormorant Garamond", libreBaskerville: "Libre Baskerville", bitter: "Bitter", crimsonText: "Crimson Text",
  ebGaramond: "EB Garamond", spectral: "Spectral", abrilFatface: "Abril Fatface", caveat: "Caveat", dancingScript: "Dancing Script",
  pacifico: "Pacifico", greatVibes: "Great Vibes",
};

const INTER: Record<number, string> = { 400: "Inter_400Regular", 500: "Inter_500Medium", 600: "Inter_600SemiBold", 700: "Inter_700Bold", 800: "Inter_800ExtraBold" };

/** Exact font face for a family/weight/style, choosing the nearest available file. */
export function fontFace(family: TextElement["fontFamily"], weight: number, italic: boolean): string {
  if (["serif", "playfairDisplay", "merriweather"].includes(family)) return `Lora_${weight >= 600 ? "700Bold" : "400Regular"}${italic ? "_Italic" : ""}`;
  if (italic) return "Inter_400Regular_Italic";
  const nearest = [400, 500, 600, 700, 800].reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
  return INTER[nearest]!;
}

const fontCache = new Map<string, Promise<string>>();
const googleFontCache = new Map<string, Promise<string>>();
/** Base64 of a bundled font file (cached). */
function fontBase64(face: string): Promise<string> {
  let p = fontCache.get(face);
  if (!p) {
    p = fetch(`/fonts/${face}.ttf`).then((r) => r.arrayBuffer()).then(toBase64);
    fontCache.set(face, p);
  }
  return p;
}

function googleFontBase64(url: string): Promise<string> {
  let promise = googleFontCache.get(url);
  if (!promise) {
    promise = fetch(url).then((response) => {
      if (!response.ok) throw new Error("Google Font download failed.");
      return response.arrayBuffer();
    }).then(toBase64);
    googleFontCache.set(url, promise);
  }
  return promise;
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** @font-face rules for the SVG itself, so a rasterised SVG uses the real fonts. */
async function embeddedGoogleFontCss(doc: DesignDocument, page: number): Promise<string> {
  const pageElements = doc.pages[page]?.elements ?? [];
  const wanted = new Set<string>();
  for (const el of pageElements) {
    if (el.type !== "text" && el.type !== "calendar") continue;
    const family = GOOGLE_FONTS[el.fontFamily];
    if (!family) continue;
    wanted.add(family);
  }
  const css: string[] = [];
  for (const family of wanted) {
    // Fetch the family's default face and let the browser synthesize requested weight/italic
    // styles where that font does not publish a matching static variant (e.g. display faces).
    const query = new URLSearchParams({ family, display: "swap" });
    let sheet: string;
    try {
      const response = await fetch(`https://fonts.googleapis.com/css2?${query}`);
      if (!response.ok) continue;
      sheet = await response.text();
    } catch {
      continue; // The bundled Inter/Lora face in the SVG remains available as a fallback.
    }
    const blocks = [...sheet.matchAll(/@font-face\s*\{([^}]+)\}/g)].map((m) => m[1]!);
    for (const block of blocks) {
      const weight = block.match(/font-weight:\s*(\d+)/)?.[1] ?? "400";
      const style = /font-style:\s*italic/.test(block) ? "italic" : "normal";
      const source = block.match(/src:\s*url\((https:[^)]+)\)\s*format\('(woff2|truetype)'\)/);
      if (!source) continue;
      try { css.push(`@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};src:url(data:font/woff2;base64,${await googleFontBase64(source[1]!)}) format("woff2");${block.match(/unicode-range:\s*([^;]+);/)?.[0] ?? ""}}`); } catch { /* use the bundled fallback */ }
    }
  }
  return css.join("");
}

async function embeddedFontCss(doc: DesignDocument, page: number): Promise<string> {
  const rules = await Promise.all(
    FONT_FILES.map(async (face) => {
      const [family, rest] = face.split("_") as [string, string];
      const weight = Number(rest.slice(0, 3));
      const italic = face.endsWith("_Italic");
      return `@font-face{font-family:"${family}";src:url(data:font/ttf;base64,${await fontBase64(face)}) format("truetype");font-weight:${weight};font-style:${italic ? "italic" : "normal"}}`;
    }),
  );
  return rules.join("") + await embeddedGoogleFontCss(doc, page);
}

// ── Images ───────────────────────────────────────────────────────

/** URL the browser can fetch for an element image source. */
export function imageUrl(src: string): string {
  if (src.startsWith("upload:")) return `${API_BASE}/api/uploads/${src.slice(7)}/content`;
  if (src.startsWith("/api/")) return `${API_BASE}${src}`;
  return src;
}

function imageSources(doc: DesignDocument): string[] {
  const out = new Set<string>();
  for (const p of doc.pages) for (const el of p.elements as DesignElement[]) if (el.type === "image" && el.visible !== false && el.src) out.add(el.src);
  return [...out];
}

/** Force Cloudinary assets through the first-party API during export so bytes can be embedded. */
function exportImageUrl(src: string): string {
  const raw = imageUrl(src);
  if (src.startsWith("data:")) return src;
  const url = new URL(raw, window.location.origin);
  if (/^\/api\/(?:template-assets|uploads)\//.test(url.pathname)) url.searchParams.set("inline", "1");
  return url.toString();
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Fetches every image in the document (with the session cookie) and returns a resolver to data URLs. */
async function embeddedImages(doc: DesignDocument): Promise<(src: string) => string> {
  const map = new Map<string, string>();
  const missing: string[] = [];
  await Promise.all(
    imageSources(doc).map(async (src) => {
      if (src.startsWith("data:")) return;
      try {
        const url = exportImageUrl(src);
        const parsedUrl = new URL(url);
        const privateUpload = parsedUrl.pathname.includes("/api/uploads/");
        const res = await fetch(url, { credentials: parsedUrl.origin === window.location.origin || privateUpload ? "include" : "omit" });
        if (!res.ok) throw new Error(`Image request failed (${res.status})`);
        map.set(src, await blobToDataUrl(await res.blob()));
      } catch {
        missing.push(src);
      }
    }),
  );
  if (missing.length) throw new Error("One or more design images could not be loaded for download. Re-select the missing photo or image, save, and try again.");
  return (src) => map.get(src) ?? (src.startsWith("data:") ? src : "");
}

// ── Raster (PNG / JPG) ───────────────────────────────────────────

function physicalWithBleed(doc: DesignDocument, bleed: boolean) {
  const extra = bleed && doc.physical.unit === "mm" ? doc.bleed * 2 : 0;
  return { width: doc.physical.width + extra, height: doc.physical.height + extra };
}

/** Print designs at the requested DPI (default 300); screen designs at native size × scale. */
export function rasterSize(doc: DesignDocument, opts: { dpi?: number; scale?: number; bleed?: boolean }) {
  const phys = physicalWithBleed(doc, !!opts.bleed);
  let dpi: number | null = null;
  let width: number;
  let height: number;
  if (doc.physical.unit === "mm") {
    dpi = opts.dpi ?? 300;
    width = (phys.width / MM_PER_INCH) * dpi;
    height = (phys.height / MM_PER_INCH) * dpi;
  } else {
    const scale = opts.scale ?? 1;
    width = phys.width * scale;
    height = phys.height * scale;
  }
  const pixels = width * height;
  if (pixels > MAX_RASTER_PIXELS) {
    const f = Math.sqrt(MAX_RASTER_PIXELS / pixels);
    width *= f;
    height *= f;
    if (dpi) dpi = Math.floor(dpi * f);
  }
  return { width: Math.round(width), height: Math.round(height), dpi };
}

export interface RasterOptions { page?: number; dpi?: number; scale?: number; bleed?: boolean; format: "png" | "jpg"; quality?: number }

export async function exportRaster(doc: DesignDocument, opts: RasterOptions): Promise<Blob> {
  const size = rasterSize(doc, opts);
  const page = opts.page ?? 0;
  const [resolver, fonts] = await Promise.all([embeddedImages(doc), embeddedFontCss(doc, page)]);
  let svg = renderSvg(doc, { page, withBleed: opts.bleed, outputSize: size, imageResolver: resolver, hidePlaceholders: true });
  svg = svg.replace(/<svg\b[^>]*>/, (open) => `${open}<defs><style>${fonts}</style></defs>`);

  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "sync";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not draw the design"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff"; // JPEG has no transparency; PNG gets the same white paper.
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(img, 0, 0, size.width, size.height);
    const type = opts.format === "jpg" ? "image/jpeg" : "image/png";
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Export failed"))), type, opts.format === "jpg" ? (opts.quality ?? 98) / 100 : undefined),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ── SVG ──────────────────────────────────────────────────────────

export async function exportSvg(doc: DesignDocument, page = 0): Promise<Blob> {
  const resolver = await embeddedImages(doc);
  return new Blob([renderSvg(doc, { page, imageResolver: resolver, hidePlaceholders: true })], { type: "image/svg+xml" });
}

// ── PDF ──────────────────────────────────────────────────────────

export interface PdfOptions { bleed?: boolean; cropMarks?: boolean; title?: string }

/** Print-ready vector PDF: all pages, exact physical size, embedded fonts, optional bleed and crop marks. */
export async function exportPdf(doc: DesignDocument, opts: PdfOptions = {}): Promise<Blob> {
  if (doc.physical.unit !== "mm") throw new Error("PDF export is for print designs (mm). Use PNG/JPG for screen designs.");
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import("jspdf"), import("svg2pdf.js")]);

  const bleedMm = opts.bleed || opts.cropMarks ? doc.bleed : 0;
  const slugMm = opts.cropMarks ? SLUG_MM : 0;
  const artW = doc.physical.width + bleedMm * 2;
  const artH = doc.physical.height + bleedMm * 2;
  const pageW = (artW + slugMm * 2) * PT_PER_MM;
  const pageH = (artH + slugMm * 2) * PT_PER_MM;

  const pdf = new jsPDF({ unit: "pt", format: [pageW, pageH], orientation: pageW > pageH ? "landscape" : "portrait", compress: true });
  pdf.setProperties({ title: opts.title ?? "PryntKit design", creator: "PryntKit" });

  // Each face (file) is its own font family. Text names its exact face via fontResolver, and
  // weight/style attributes are dropped below, so jsPDF embeds each used file once.
  for (const face of FONT_FILES) {
    pdf.addFileToVFS(`${face}.ttf`, await fontBase64(face));
    pdf.addFont(`${face}.ttf`, face, "normal");
  }
  const usesGoogleFonts = doc.pages.some((p) => p.elements.some((el) => (el.type === "text" || el.type === "calendar") && GOOGLE_FONTS[el.fontFamily]));
  const hasBlendModes = doc.pages.some((p) => p.elements.some((el) => el.blendMode && el.blendMode !== "normal"));
  const requiresRasterPdf = usesGoogleFonts || hasBlendModes || doc.pages.some((p) => p.elements.some((el) => (el.type === "text" || el.type === "calendar") && el.fontFamily === "arial"));
  const resolver = requiresRasterPdf ? undefined : await embeddedImages(doc);

  for (let page = 0; page < doc.pages.length; page++) {
    if (page > 0) pdf.addPage([pageW, pageH], pageW > pageH ? "landscape" : "portrait");
    if (requiresRasterPdf) {
      const raster = await exportRaster(doc, { page, dpi: 600, bleed: bleedMm > 0, format: "png" });
      pdf.addImage(await blobToDataUrl(raster), "PNG", slugMm * PT_PER_MM, slugMm * PT_PER_MM, artW * PT_PER_MM, artH * PT_PER_MM, undefined, "FAST");
      if (opts.cropMarks) {
        const s = slugMm * PT_PER_MM;
        const b = bleedMm * PT_PER_MM;
        const trimL = s + b, trimT = s + b, trimR = pageW - s - b, trimB = pageH - s - b;
        const len = 6 * PT_PER_MM;
        const gap = b + 1 * PT_PER_MM;
        pdf.setLineWidth(0.25);
        pdf.setDrawColor(0, 0, 0);
        for (const [x, y, dx, dy] of [[trimL, trimT, -1, -1], [trimR, trimT, 1, -1], [trimL, trimB, -1, 1], [trimR, trimB, 1, 1]] as const) {
          pdf.line(x + dx * gap, y, x + dx * (gap + len), y);
          pdf.line(x, y + dy * gap, x, y + dy * (gap + len));
        }
      }
      continue;
    }
    const markup = renderSvg(doc, {
      page,
      withBleed: bleedMm > 0,
      fontResolver: (family, weight, italic) => fontFace(family, weight, italic),
      imageResolver: resolver,
      hidePlaceholders: true,
    });
    const svgEl = new DOMParser().parseFromString(markup.replace(/ font-(?:weight|style)="[^"]*"/g, ""), "image/svg+xml").documentElement as unknown as SVGElement;
    // svg2pdf measures text through the DOM, so the SVG must be attached while converting.
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden";
    host.appendChild(svgEl);
    document.body.appendChild(host);
    try {
      await svg2pdf(svgEl, pdf, { x: slugMm * PT_PER_MM, y: slugMm * PT_PER_MM, width: artW * PT_PER_MM, height: artH * PT_PER_MM });
    } finally {
      host.remove();
    }

    if (opts.cropMarks) {
      const s = slugMm * PT_PER_MM;
      const b = bleedMm * PT_PER_MM;
      const trimL = s + b, trimT = s + b, trimR = pageW - s - b, trimB = pageH - s - b;
      const len = 6 * PT_PER_MM;
      const gap = b + 1 * PT_PER_MM; // marks start just outside the bleed
      pdf.setLineWidth(0.25);
      pdf.setDrawColor(0, 0, 0);
      for (const [x, y, dx, dy] of [[trimL, trimT, -1, -1], [trimR, trimT, 1, -1], [trimL, trimB, -1, 1], [trimR, trimB, 1, 1]] as const) {
        pdf.line(x + dx * gap, y, x + dx * (gap + len), y);
        pdf.line(x, y + dy * gap, x, y + dy * (gap + len));
      }
    }
  }
  return pdf.output("blob");
}

/** Word-compatible DOCX with each finished design page placed at its selected physical size. */
export async function exportDocx(doc: DesignDocument, title: string): Promise<Blob> {
  const widthMm = doc.physical.unit === "mm" ? doc.physical.width : doc.physical.width * 25.4 / 96;
  const heightMm = doc.physical.unit === "mm" ? doc.physical.height : doc.physical.height * 25.4 / 96;
  const widthEmu = Math.round(widthMm * 36_000);
  const heightEmu = Math.round(heightMm * 36_000);
  const widthTwips = Math.round(widthMm * 1440 / 25.4);
  const heightTwips = Math.round(heightMm * 1440 / 25.4);
  const files: Record<string, Uint8Array> = {};
  const imageRuns: string[] = [];
  const relations: string[] = [];

  for (let page = 0; page < doc.pages.length; page++) {
      const raster = await exportRaster(doc, { page, dpi: 600, format: "png" });
    const imageName = `page-${page + 1}.png`;
    const relId = `rId${page + 1}`;
    files[`word/media/${imageName}`] = new Uint8Array(await raster.arrayBuffer());
    relations.push(`<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${imageName}"/>`);
    imageRuns.push(`${page ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : ""}<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${widthEmu}" cy="${heightEmu}"/><wp:docPr id="${page + 1}" name="${escapeXml(title)} page ${page + 1}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${page + 1}" name="${imageName}"/><pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`);
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${imageRuns.join("")}<w:sectPr><w:pgSz w:w="${widthTwips}" w:h="${heightTwips}"/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  files["[Content_Types].xml"] = new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  files["_rels/.rels"] = new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  files["word/document.xml"] = new TextEncoder().encode(documentXml);
  files["word/_rels/document.xml.rels"] = new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relations.join("")}</Relationships>`);

  return new Blob([zipSync(files, { level: 0 })], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[char]!);
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Catalogue card preview (~900 px wide JPEG) as a data URL; sent with "Publish" by the builder. */
export async function previewJpegDataUrl(doc: DesignDocument): Promise<string> {
  const opts = doc.physical.unit === "mm" ? { dpi: Math.round(900 / (doc.physical.width / MM_PER_INCH)) } : { scale: 900 / doc.physical.width };
  const blob = await exportRaster(doc, { ...opts, format: "jpg", quality: 85 });
  return blobToDataUrl(blob);
}
