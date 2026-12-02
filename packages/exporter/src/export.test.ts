import { designDocument, type DesignDocument } from "@pryntkit/design-schema";
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import * as mupdf from "mupdf";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { exportJpg, exportPdf, exportPng, rasterSize } from "./export.js";
import { fontFace } from "./fonts.js";

const QR = "https://pryntkit.co.ke/e/harambee-2026";

function a4(pages = 1): DesignDocument {
  return designDocument.parse({
    schemaVersion: 1,
    canvas: { width: 600, height: 848.53 },
    physical: { width: 210, height: 297, unit: "mm" },
    bleed: 3,
    pages: Array.from({ length: pages }, (_, i) => ({
      id: `p${i}`,
      background: "#fbf3e4",
      elements: [
        { id: `t${i}`, type: "text", x: 40, y: 40, width: 520, height: 90, text: `Harambee ${i + 1}`, fontFamily: "sans", fontSize: 64, fontWeight: 800, color: "#1c1917" },
        { id: `s${i}`, type: "text", x: 40, y: 140, width: 520, height: 40, text: "Karibu sana", fontFamily: "serif", fontSize: 28, italic: true, color: "#c2410c" },
        { id: `q${i}`, type: "qr", x: 200, y: 400, width: 200, height: 200, content: QR, foreground: "#111111", background: "#ffffff" },
      ],
    })),
  });
}

function scanRgba(data: Uint8Array | Buffer, width: number, height: number): string | null {
  return jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), width, height)?.data ?? null;
}

describe("raster exports", () => {
  it("renders A4 at 300 DPI with a scannable QR (PNG)", () => {
    const png = exportPng(a4());
    expect([png.width, png.height, png.dpi]).toEqual([2480, 3508, 300]);
    const decoded = PNG.sync.read(png.data);
    expect(scanRgba(decoded.data, decoded.width, decoded.height)).toBe(QR);
  });

  it("produces a JPEG with the bleed area included and a scannable QR", () => {
    const jpg = exportJpg(a4(), { dpi: 150, bleed: true });
    // (210 + 6) mm and (297 + 6) mm at 150 DPI
    expect([jpg.width, jpg.height]).toEqual([1276, 1789]);
    const decoded = jpeg.decode(jpg.data, { useTArray: true });
    expect(scanRgba(decoded.data, decoded.width, decoded.height)).toBe(QR);
  });

  it("caps very large outputs and reports the reduced DPI", () => {
    const banner = { ...a4(), physical: { width: 850, height: 2000, unit: "mm" as const } };
    const size = rasterSize(banner, { dpi: 300 });
    expect(size.width * size.height).toBeLessThanOrEqual(40_000_000);
    expect(size.dpi).toBeLessThan(300);
  });
});

describe("PDF export", () => {
  it("is vector, multi-page, exact size and embeds the fonts", async () => {
    const pdf = await exportPdf(a4(2), { title: "Test" });
    const doc = mupdf.Document.openDocument(pdf, "application/pdf");
    expect(doc.countPages()).toBe(2);
    const [x0, y0, x1, y1] = doc.loadPage(0).getBounds();
    expect(((x1 - x0) * 25.4) / 72).toBeCloseTo(210, 1);
    expect(((y1 - y0) * 25.4) / 72).toBeCloseTo(297, 1);

    const raw = pdf.toString("latin1");
    expect(raw).toContain("/FontFile2"); // embedded TrueType fonts
    expect(raw).toMatch(/Inter-ExtraBold|Inter ExtraBold|InterExtraBold/);
    expect(raw).toMatch(/Lora-Italic|Lora Italic/);
    expect(raw).not.toContain("/Subtype /Image"); // no rasterised artwork

    // Text stays real text.
    expect(doc.loadPage(1).toStructuredText().asText()).toContain("Harambee 2");
  });

  it("adds bleed and crop-mark slug to the page size, and the printed QR scans", async () => {
    const pdf = await exportPdf(a4(), { cropMarks: true });
    const doc = mupdf.Document.openDocument(pdf, "application/pdf");
    const page = doc.loadPage(0);
    const [x0, , x1] = page.getBounds();
    expect(((x1 - x0) * 25.4) / 72).toBeCloseTo(210 + 6 + 20, 1);

    const pixmap = page.toPixmap(mupdf.Matrix.scale(3, 3), mupdf.ColorSpace.DeviceRGB, true);
    const png = PNG.sync.read(Buffer.from(pixmap.asPNG()));
    expect(scanRgba(png.data, png.width, png.height)).toBe(QR);
  });

  it("refuses screen-only designs", async () => {
    const social = { ...a4(), physical: { width: 1080, height: 1080, unit: "px" as const } };
    await expect(exportPdf(social)).rejects.toThrow(/print designs/);
  });
});

describe("fontFace", () => {
  it("maps weights to the nearest bundled face", () => {
    expect(fontFace("sans", 800, false)).toBe("Inter_800ExtraBold");
    expect(fontFace("sans", 650, false)).toBe("Inter_600SemiBold");
    expect(fontFace("serif", 700, true)).toBe("Lora_700Bold_Italic");
    expect(fontFace("sans", 700, true)).toBe("Inter_400Regular_Italic");
  });
});

describe("image crop rendering", () => {
  // 40×20 image: left half red, right half blue (large enough that smoothing doesn't blur the centre).
  const png = new PNG({ width: 40, height: 20 });
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 40; x++) png.data.set(x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * 40 + x) * 4);
  const dataUri = `data:image/png;base64,${PNG.sync.write(png).toString("base64")}`;

  function centre(crop: { x: number; flipX?: boolean; rotate?: 0 | 180 }) {
    const doc = designDocument.parse({
      schemaVersion: 1,
      canvas: { width: 100, height: 100 },
      physical: { width: 100, height: 100, unit: "px" },
      pages: [{ id: "p", background: "#ffffff", elements: [
        { id: "img", type: "image", x: 0, y: 0, width: 100, height: 100, src: "upload:00000000-0000-4000-8000-000000000000", crop: { zoom: 1, y: 0, rotate: 0, flipX: false, aspect: 2, ...crop } },
      ] }],
    });
    const out = exportPng(doc, { imageResolver: () => dataUri });
    const decoded = PNG.sync.read(out.data);
    const i = (50 * decoded.width + 50) * 4;
    return [decoded.data[i], decoded.data[i + 1], decoded.data[i + 2]];
  }

  it("pans across the overflow and flips", () => {
    expect(centre({ x: -1 })).toEqual([255, 0, 0]);
    expect(centre({ x: 1 })).toEqual([0, 0, 255]);
    expect(centre({ x: -1, flipX: true })).toEqual([0, 0, 255]);
    expect(centre({ x: -1, rotate: 180 })).toEqual([0, 0, 255]);
  });
});
