import path from "node:path";
import type { DesignDocument } from "@pryntkit/design-schema";
import { renderSvg } from "@pryntkit/renderer";
import { Resvg } from "@resvg/resvg-js";
import jpeg from "jpeg-js";
import PDFDocument from "pdfkit";
import SVGtoPDF from "svg-to-pdfkit";
import { FONT_DIR, fontFace, fontFiles } from "./fonts.js";

const MM_PER_INCH = 25.4;
const PT_PER_MM = 72 / MM_PER_INCH;
/** Raster safety limit (~40 megapixels) so very large banners can't exhaust memory. */
export const MAX_RASTER_PIXELS = 40_000_000;

export interface RasterResult {
  data: Buffer;
  width: number;
  height: number;
  /** Effective resolution for print designs (null for screen/px designs). */
  dpi: number | null;
}

function physicalWithBleed(doc: DesignDocument, bleed: boolean) {
  const extra = bleed && doc.physical.unit === "mm" ? doc.bleed * 2 : 0;
  return { width: doc.physical.width + extra, height: doc.physical.height + extra };
}

/**
 * Target pixel size: print designs at the requested DPI (default 300), screen designs at their
 * native pixel size × scale. Reduced proportionally if it would exceed MAX_RASTER_PIXELS.
 */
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

import type { ImageResolver } from "@pryntkit/renderer";

export interface ExportImageOptions {
  /** Resolves "upload:<id>" sources to data URIs (exports must embed images). */
  imageResolver?: ImageResolver;
}

function rasterize(doc: DesignDocument, opts: { page?: number; dpi?: number; scale?: number; bleed?: boolean } & ExportImageOptions) {
  const size = rasterSize(doc, opts);
  const svg = renderSvg(doc, { page: opts.page ?? 0, withBleed: opts.bleed, outputSize: size, imageResolver: opts.imageResolver, hidePlaceholders: true });
  const resvg = new Resvg(svg, {
    fitTo: { mode: "original" },
    font: { loadSystemFonts: false, fontFiles: fontFiles(), defaultFontFamily: "Inter" },
    background: "#ffffff",
  });
  return { image: resvg.render(), dpi: size.dpi };
}

export function exportPng(doc: DesignDocument, opts: { page?: number; dpi?: number; scale?: number; bleed?: boolean } & ExportImageOptions = {}): RasterResult {
  const { image, dpi } = rasterize(doc, opts);
  return { data: image.asPng(), width: image.width, height: image.height, dpi };
}

export function exportJpg(
  doc: DesignDocument,
  opts: { page?: number; dpi?: number; scale?: number; bleed?: boolean; quality?: number } & ExportImageOptions = {},
): RasterResult {
  const { image, dpi } = rasterize(doc, opts);
  // Flatten onto white (JPEG has no alpha).
  const rgba = Buffer.from(image.pixels);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3]! / 255;
    rgba[i] = Math.round(rgba[i]! * a + 255 * (1 - a));
    rgba[i + 1] = Math.round(rgba[i + 1]! * a + 255 * (1 - a));
    rgba[i + 2] = Math.round(rgba[i + 2]! * a + 255 * (1 - a));
    rgba[i + 3] = 255;
  }
  const encoded = jpeg.encode({ data: rgba, width: image.width, height: image.height }, opts.quality ?? 92);
  return { data: Buffer.from(encoded.data), width: image.width, height: image.height, dpi };
}

export interface PdfOptions extends ExportImageOptions {
  bleed?: boolean;
  /** Draw trim marks outside the bleed area (adds a 10 mm slug around each page). */
  cropMarks?: boolean;
  title?: string;
}

const SLUG_MM = 10;

/**
 * Print-ready vector PDF: all pages, exact physical size, embedded fonts (OFL),
 * optional bleed and crop marks. Vector shapes and QR codes stay vector.
 */
export async function exportPdf(doc: DesignDocument, opts: PdfOptions = {}): Promise<Buffer> {
  if (doc.physical.unit !== "mm") throw new Error("PDF export is for print designs (mm). Use PNG/JPG for screen designs.");
  const bleedMm = opts.bleed || opts.cropMarks ? doc.bleed : 0;
  const slugMm = opts.cropMarks ? SLUG_MM : 0;
  const artW = doc.physical.width + bleedMm * 2;
  const artH = doc.physical.height + bleedMm * 2;
  const pageW = (artW + slugMm * 2) * PT_PER_MM;
  const pageH = (artH + slugMm * 2) * PT_PER_MM;

  const pdf = new PDFDocument({
    autoFirstPage: false,
    compress: true,
    info: { Title: opts.title ?? "PryntKit design", Producer: "PryntKit", Creator: "PryntKit" },
  });
  const faces = new Set<string>();
  const register = (face: string) => {
    if (!faces.has(face)) {
      pdf.registerFont(face, path.join(FONT_DIR, `${face}.ttf`));
      faces.add(face);
    }
    return face;
  };

  const chunks: Buffer[] = [];
  pdf.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
  });

  for (let page = 0; page < doc.pages.length; page++) {
    pdf.addPage({ size: [pageW, pageH], margin: 0 });
    const svg = renderSvg(doc, {
      page,
      withBleed: bleedMm > 0,
      // Encode the exact face in font-family so svg-to-pdfkit can pick it.
      fontResolver: (family, weight, italic) => `pryntkit-face:${fontFace(family, weight, italic)}`,
      imageResolver: opts.imageResolver,
      hidePlaceholders: true,
    });
    SVGtoPDF(pdf, svg, slugMm * PT_PER_MM, slugMm * PT_PER_MM, {
      width: artW * PT_PER_MM,
      height: artH * PT_PER_MM,
      preserveAspectRatio: "none",
      assumePt: false,
      fontCallback: (family: string) => {
        const match = /pryntkit-face:([A-Za-z0-9_]+)/.exec(family);
        return register(match?.[1] ?? "Inter_400Regular");
      },
    });

    if (opts.cropMarks) {
      const s = slugMm * PT_PER_MM;
      const b = bleedMm * PT_PER_MM;
      const trimL = s + b;
      const trimT = s + b;
      const trimR = pageW - s - b;
      const trimB = pageH - s - b;
      const len = 6 * PT_PER_MM;
      const gap = b + 1 * PT_PER_MM; // marks start just outside the bleed
      pdf.save().lineWidth(0.25).strokeColor("#000000");
      for (const [x, y, dx, dy] of [
        [trimL, trimT, -1, -1],
        [trimR, trimT, 1, -1],
        [trimL, trimB, -1, 1],
        [trimR, trimB, 1, 1],
      ] as const) {
        pdf.moveTo(x + dx * gap, y).lineTo(x + dx * (gap + len), y).stroke();
        pdf.moveTo(x, y + dy * gap).lineTo(x, y + dy * (gap + len)).stroke();
      }
      pdf.restore();
    }
  }
  pdf.end();
  return done;
}
