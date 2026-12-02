import { describe, expect, it } from "vitest";
import {
  applyFields,
  buildWhatsAppLink,
  buildWifiPayload,
  checkFieldTargets,
  designDocument,
  formatDateValue,
  referencedUploads,
  templateFields,
  validateQrContent,
  validateValues,
} from "./index.js";

const doc = designDocument.parse({
  schemaVersion: 1,
  canvas: { width: 600, height: 848 },
  physical: { width: 210, height: 297, unit: "mm" },
  pages: [
    {
      id: "p1",
      background: "#ffffff",
      elements: [
        { id: "title", type: "text", x: 10, y: 10, width: 500, height: 80, text: "Hello", fontFamily: "sans", fontSize: 40, color: "#000000" },
        { id: "band", type: "rect", x: 0, y: 0, width: 600, height: 50, fill: "#ff0000" },
        { id: "qr", type: "qr", x: 400, y: 600, width: 150, height: 150, content: "https://example.co.ke", foreground: "#000000", background: "#ffffff" },
        { id: "badge", type: "text", x: 10, y: 700, width: 200, height: 30, text: "VIP", fontFamily: "sans", fontSize: 20, color: "#000000" },
      ],
    },
  ],
});

const fields = templateFields.parse([
  { key: "title", label: "Title", type: "text", targets: [{ elementId: "title", property: "text" }], default: "Hello", maxLength: 20, required: true },
  { key: "accent", label: "Accent", type: "color", targets: [{ elementId: "band", property: "fill" }, { elementId: "title", property: "color" }], default: "#ff0000", allowedColors: ["#ff0000", "#0000ff"] },
  { key: "date", label: "Date", type: "date", targets: [{ elementId: "badge", property: "text" }], default: "2026-12-12", dateFormat: "long" },
  { key: "link", label: "QR link", type: "qr", targets: [{ elementId: "qr", property: "content" }], default: "https://example.co.ke", qrTypes: ["url", "whatsapp"] },
  { key: "show_badge", label: "Show badge", type: "checkbox", targets: [{ elementId: "badge", property: "visible" }], default: "true" },
]);

describe("design document", () => {
  it("rejects duplicate element ids and unsafe values", () => {
    const bad = structuredClone(doc) as unknown as { pages: { elements: { id: string }[] }[] };
    bad.pages[0]!.elements[1]!.id = "title";
    expect(designDocument.safeParse(bad).success).toBe(false);

    const img = { ...structuredClone(doc) };
    img.pages[0]!.elements.push({ id: "img", type: "image", x: 0, y: 0, width: 1, height: 1, src: "javascript:alert(1)", fit: "cover" } as never);
    expect(designDocument.safeParse(img).success).toBe(false);
  });

  it("rejects path data containing markup", () => {
    const withPath = structuredClone(doc);
    withPath.pages[0]!.elements.push({ id: "p", type: "path", x: 0, y: 0, width: 1, height: 1, d: 'M0 0"/><script>', fill: null } as never);
    expect(designDocument.safeParse(withPath).success).toBe(false);
  });
});

describe("field targets", () => {
  it("accepts valid targets and flags disallowed properties", () => {
    expect(checkFieldTargets(doc, fields)).toEqual([]);
    const bad = templateFields.parse([{ key: "x", label: "X", type: "text", targets: [{ elementId: "band", property: "text" }], default: "" }]);
    expect(checkFieldTargets(doc, bad)[0]).toMatch(/cannot edit "text" on a rect/);
    const missing = templateFields.parse([{ key: "x", label: "X", type: "text", targets: [{ elementId: "nope", property: "text" }], default: "" }]);
    expect(checkFieldTargets(doc, missing)[0]).toMatch(/missing element/);
  });
});

describe("validateValues", () => {
  it("rejects unknown keys so locked properties can't be edited", () => {
    const { errors } = validateValues(fields, { title: "Hi", fontSize: "999" });
    expect(errors).toEqual({ fontSize: "This field can't be edited" });
  });

  it("enforces length, required, palette, date and qr rules", () => {
    const { errors } = validateValues(fields, {
      title: "x".repeat(21),
      accent: "#00ff00",
      date: "12/12/2026",
      link: "javascript:alert(1)",
      show_badge: "yes",
    });
    expect(Object.keys(errors).sort()).toEqual(["accent", "date", "link", "show_badge", "title"]);
    expect(validateValues(fields, { title: "  " }).errors.title).toMatch(/required/);
    expect(validateValues(fields, { title: "Line\nbreak" }).errors.title).toMatch(/single line/);
  });

  it("fills defaults for omitted fields", () => {
    const { values, errors } = validateValues(fields, { title: "Gala" });
    expect(errors).toEqual({});
    expect(values).toMatchObject({ title: "Gala", accent: "#ff0000", show_badge: "true" });
  });
});

describe("applyFields", () => {
  it("writes only the targeted properties and leaves the template untouched", () => {
    const out = applyFields(doc, fields, { title: "Gala Night", accent: "#0000ff", date: "2026-12-12", link: "https://wa.me/254700000000", show_badge: "false" });
    const els = Object.fromEntries(out.pages[0]!.elements.map((e) => [e.id, e])) as Record<string, Record<string, unknown>>;
    expect(els.title).toMatchObject({ text: "Gala Night", color: "#0000ff", fontSize: 40 });
    expect(els.band).toMatchObject({ fill: "#0000ff", width: 600 });
    expect(els.badge).toMatchObject({ text: "12 December 2026", visible: false });
    expect(els.qr).toMatchObject({ content: "https://wa.me/254700000000" });
    expect((doc.pages[0]!.elements[0] as { text: string }).text).toBe("Hello");
  });

  it("formats dates in Kenyan English", () => {
    expect(formatDateValue("2026-12-05", "full")).toBe("Saturday, 5 December 2026");
  });
});

describe("QR content", () => {
  it.each([
    ["https://pryntkit.co.ke/events", "url"],
    ["https://wa.me/254700000000?text=Hi", "whatsapp"],
    ["mailto:hello@example.com", "email"],
    ["tel:+254700000000", "phone"],
    ["WIFI:T:WPA;S:Cafe;P:secret;;", "wifi"],
    ["https://maps.app.goo.gl/abc123", "location"],
    ["Price:500 — pay at the door", "text"],
  ])("accepts %s as %s", (content, type) => {
    expect(validateQrContent(content)).toEqual({ ok: true, type });
  });

  it.each(["javascript:alert(1)", "data:text/html,<b>x</b>", "file:///etc/passwd", "intent://scan", "ftp://x.com", "https://user:pw@x.com", "https://localhost", ""])(
    "rejects %s",
    (content) => {
      expect(validateQrContent(content).ok).toBe(false);
    },
  );

  it("restricts to allowed types", () => {
    expect(validateQrContent("hello", ["url"]).ok).toBe(false);
  });

  it("builds WhatsApp links from Kenyan numbers and escapes Wi-Fi payloads", () => {
    expect(buildWhatsAppLink("0712 345 678", "Hi there")).toBe("https://wa.me/254712345678?text=Hi%20there");
    expect(buildWifiPayload('My;Cafe', 'p:a"ss')).toBe('WIFI:T:WPA;S:My\\;Cafe;P:p\\:a\\"ss;;');
  });
});

describe("image fields", () => {
  const imgDoc = designDocument.parse({
    schemaVersion: 1,
    canvas: { width: 100, height: 100 },
    physical: { width: 100, height: 100, unit: "px" },
    pages: [{ id: "p", background: "#ffffff", elements: [{ id: "photo", type: "image", x: 0, y: 0, width: 100, height: 100, src: "", placeholder: "Your photo" }] }],
  });
  const imgFields = templateFields.parse([{ key: "photo", label: "Photo", type: "image", targets: [{ elementId: "photo", property: "src" }], default: "", required: true }]);
  const id = "8f14e45f-ceea-4e7a-9c4b-2d6f1a1b2c3d";

  it("validates image values and applies upload + crop", () => {
    expect(validateValues(imgFields, { photo: "" }).errors.photo).toMatch(/required/);
    expect(validateValues(imgFields, { photo: "https://evil.example/x.png" }).errors.photo).toBe("Choose a valid image");
    expect(validateValues(imgFields, { photo: JSON.stringify({ upload: id, zoom: 9 }) }).errors.photo).toBe("Choose a valid image");
    const value = JSON.stringify({ upload: id, zoom: 2, x: 0.5, y: -0.25, rotate: 90, flipX: true });
    expect(validateValues(imgFields, { photo: value }).errors).toEqual({});
    const out = applyFields(imgDoc, imgFields, { photo: value });
    expect(out.pages[0]!.elements[0]).toMatchObject({ src: `upload:${id}`, crop: { zoom: 2, x: 0.5, y: -0.25, rotate: 90, flipX: true } });
    expect(referencedUploads(imgFields, { photo: value })).toEqual([id]);
  });

  it("never accepts data or javascript image sources in documents", () => {
    for (const src of ["data:image/png;base64,AAAA", "javascript:alert(1)", "upload:not-a-uuid"]) {
      const bad = structuredClone(imgDoc);
      (bad.pages[0]!.elements[0] as { src: string }).src = src;
      expect(designDocument.safeParse(bad).success).toBe(false);
    }
  });
});

describe("calendar fields", () => {
  const doc = designDocument.parse({
    schemaVersion: 1,
    canvas: { width: 600, height: 600 },
    physical: { width: 100, height: 100, unit: "mm" },
    pages: [
      {
        id: "p",
        background: "#ffffff",
        elements: [
          { id: "cal", type: "calendar", x: 0, y: 0, width: 600, height: 500, date: "2026-02-14", color: "#111111" },
          { id: "when", type: "text", x: 0, y: 520, width: 600, height: 60, text: "", fontFamily: "sans", fontSize: 30, color: "#111111" },
        ],
      },
    ],
  });
  const fields = templateFields.parse([
    { key: "date", label: "Date", type: "date", dateFormat: "long", default: "2026-02-14", targets: [{ elementId: "cal", property: "date" }, { elementId: "when", property: "text" }] },
    { key: "marker", label: "Marker colour", type: "color", default: "#d4202c", targets: [{ elementId: "cal", property: "markerColor" }] },
  ]);

  it("lets a date field drive a calendar (raw date) and a text (formatted) at once", () => {
    expect(checkFieldTargets(doc, fields)).toEqual([]);
    const { values, errors } = validateValues(fields, { date: "2027-12-25", marker: "#0f766e" });
    expect(errors).toEqual({});
    const out = applyFields(doc, fields, values);
    const [cal, when] = out.pages[0]!.elements as [Record<string, unknown>, Record<string, unknown>];
    expect(cal.date).toBe("2027-12-25");
    expect(cal.markerColor).toBe("#0f766e");
    expect(when.text).toBe("25 December 2027");
    expect(designDocument.safeParse(out).success).toBe(true);
  });

  it("cannot target calendar properties that are not editable", () => {
    const bad = templateFields.parse([{ key: "c", label: "C", type: "color", default: "#000000", targets: [{ elementId: "cal", property: "color" }] }]);
    expect(checkFieldTargets(doc, bad)).toEqual(['Field "c" cannot edit "color" on a calendar element']);
  });
});
