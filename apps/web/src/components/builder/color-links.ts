import { type DesignDocument, type DesignElement, EDITABLE_PROPERTIES } from "@pryntkit/design-schema";

/** The property holding an element's main colour (what "change colour" means for it). */
export type ColorProp = "color" | "fill" | "stroke" | "foreground" | "markerColor" | "frameStroke";

export function colorProp(el: DesignElement): ColorProp | null {
  switch (el.type) {
    case "text":
      return "color";
    case "rect":
    case "ellipse":
    case "path":
      // Outline-only shapes and line icons are coloured by their stroke.
      return el.fill === null && el.stroke ? "stroke" : "fill";
    case "qr":
      return "foreground";
    case "calendar":
      return "markerColor";
    case "image":
      return el.frameStroke ? "frameStroke" : null;
  }
}

export function colorOf(el: DesignElement): string | null {
  const prop = colorProp(el);
  const v = prop ? (el as unknown as Record<string, unknown>)[prop] : null;
  return typeof v === "string" ? v : null;
}

export function setColor(el: DesignElement, color: string): DesignElement {
  const prop = colorProp(el);
  return prop ? ({ ...el, [prop]: color } as DesignElement) : el;
}

/** Every element (on any page) sharing this colour link. */
export function linkedElements(doc: DesignDocument, link: string): DesignElement[] {
  return doc.pages.flatMap((p) => p.elements.filter((e) => e.colorLink === link));
}

/**
 * After `el` changed, copies its main colour to the other elements of its colour link.
 * Mutates `doc`; returns it for convenience.
 */
export function syncLinkedColor(doc: DesignDocument, elId: string): DesignDocument {
  const el = doc.pages.flatMap((p) => p.elements).find((e) => e.id === elId);
  const color = el && colorOf(el);
  if (!el?.colorLink || !color) return doc;
  for (const p of doc.pages) p.elements = p.elements.map((e) => (e.id !== el.id && e.colorLink === el.colorLink ? setColor(e, color) : e));
  return doc;
}

export function uniqueColorLink(doc: DesignDocument): string {
  const taken = new Set(doc.pages.flatMap((p) => p.elements.map((e) => e.colorLink).filter(Boolean)));
  for (let i = 1; ; i++) if (!taken.has(`colour-${i}`)) return `colour-${i}`;
}

/** Field targets that let one customer colour field recolour the whole link. */
export function linkedColorTargets(doc: DesignDocument, link: string): { elementId: string; property: Exclude<ColorProp, "frameStroke"> }[] {
  return linkedElements(doc, link).flatMap((e) => {
    const prop = colorProp(e);
    return prop && prop !== "frameStroke" && (EDITABLE_PROPERTIES[e.type] as readonly string[]).includes(prop) ? [{ elementId: e.id, property: prop }] : [];
  });
}
