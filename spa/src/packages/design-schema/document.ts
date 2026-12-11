import { z } from "zod";

/**
 * Canonical design document. One format is shared by the admin builder, the customer editor,
 * the preview renderer, exports and print production.
 *
 * Coordinates are in "canvas units" (the document's own coordinate space). The physical size
 * (mm or px) maps the canvas onto paper or a screen, so print exports keep exact dimensions.
 */

export const hexColor = z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Use a hex colour like #1a2b3c");

const finite = z.number().finite();
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);

export const BLEND_MODES = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion"] as const;

const base = {
  id,
  x: finite,
  y: finite,
  width: finite.nonnegative(),
  height: finite.nonnegative(),
  rotation: finite.optional(),
  opacity: z.number().min(0).max(1).optional(),
  blendMode: z.enum(BLEND_MODES).optional(),
  visible: z.boolean().optional(),
  /** Builder lock state; renderer ignores it, while the builder prevents canvas edits. */
  locked: z.boolean().optional(),
  /** Elements sharing a groupId are selected, moved and aligned together in the builder. */
  groupId: id.optional(),
  /** Repeat this layer from page 1 on every later page (useful for footers and page numbers). */
  repeatOnPages: z.boolean().optional(),
  /** Elements sharing a colorLink change their main colour together in the builder. */
  colorLink: id.optional(),
};

export const rectElement = z.object({
  ...base,
  type: z.literal("rect"),
  fill: hexColor.nullable(),
  stroke: hexColor.optional(),
  strokeWidth: finite.nonnegative().optional(),
  radius: finite.nonnegative().optional(),
  strokeDasharray: z.string().regex(/^[0-9 .,]{1,40}$/).optional(),
});

export const ellipseElement = z.object({
  ...base,
  type: z.literal("ellipse"),
  fill: hexColor.nullable(),
  stroke: hexColor.optional(),
  strokeWidth: finite.nonnegative().optional(),
});

/** Path data is restricted to SVG path commands and numbers (no arbitrary markup). */
export const pathElement = z.object({
  ...base,
  type: z.literal("path"),
  d: z.string().regex(/^[MmLlHhVvCcSsQqTtAaZz0-9 .,\-eE]{1,20000}$/, "Invalid path data"),
  fill: hexColor.nullable(),
  stroke: hexColor.optional(),
  strokeWidth: finite.nonnegative().optional(),
  strokeDasharray: z.string().regex(/^[0-9 .,]{1,40}$/).optional(),
  /**
   * Coordinate box of `d` (e.g. 24 × 24 for icons, 100 × 100 for library shapes). When set, the
   * path is stretched to the element's width × height and `strokeWidth` is in these units, so
   * shapes and icons scale cleanly when resized. Without it, `d` is in canvas units.
   */
  view: z.object({ width: finite.positive(), height: finite.positive() }).optional(),
  /** Round caps and joins (line icons). */
  rounded: z.boolean().optional(),
});

export const FONT_FAMILIES = [
  "sans", "serif", "display", "arial", "poppins", "montserrat", "roboto", "openSans", "playfairDisplay", "merriweather", "oswald", "dmSans",
  "inter", "lato", "nunito", "nunitoSans", "raleway", "workSans", "sourceSans3", "sourceSerif4", "ubuntu", "rubik", "manrope", "outfit",
  "plusJakartaSans", "spaceGrotesk", "lexend", "barlow", "barlowCondensed", "titilliumWeb", "bebasNeue", "anton", "teko", "archivo",
  "archivoBlack", "bigShouldersDisplay", "sairaCondensed", "robotoCondensed", "fjallaOne", "leagueSpartan", "archivoNarrow", "urbanist", "quicksand", "comfortaa", "josefinSans", "josefinSlab", "cormorantGaramond", "libreBaskerville", "bitter",
  "crimsonText", "ebGaramond", "spectral", "abrilFatface", "caveat", "dancingScript", "pacifico", "greatVibes",
] as const;

export const FONT_LABELS: Record<(typeof FONT_FAMILIES)[number], string> = {
  sans: "Inter (default)", serif: "Lora", display: "Inter Display", arial: "Arial", poppins: "Poppins", montserrat: "Montserrat", roboto: "Roboto",
  openSans: "Open Sans", playfairDisplay: "Playfair Display", merriweather: "Merriweather", oswald: "Oswald", dmSans: "DM Sans",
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

export const textSpanStyle = z.object({
  start: z.number().int().min(0).max(2000),
  end: z.number().int().min(1).max(2000),
  color: hexColor.optional(),
  /** Authored inline size; flex text scales it proportionally with the fitted base size. */
  fontSize: finite.positive().max(600).optional(),
  fontWeight: z.union([z.literal(400), z.literal(500), z.literal(600), z.literal(700), z.literal(800)]).optional(),
  italic: z.boolean().optional(),
}).refine((span) => span.end > span.start, "Text span end must follow its start");

export const textElement = z.object({
  ...base,
  type: z.literal("text"),
  text: z.string().max(2000),
  /** Inline formatting for selected character ranges. Positions use JavaScript string offsets. */
  textSpanStyles: z.array(textSpanStyle).max(2000).optional(),
  fontFamily: z.enum(FONT_FAMILIES),
  fontSize: finite.positive(),
  fontWeight: z.union([z.literal(400), z.literal(500), z.literal(600), z.literal(700), z.literal(800)]).default(400),
  italic: z.boolean().default(false),
  color: hexColor,
  align: z.enum(["left", "center", "right"]).default("left"),
  verticalAlign: z.enum(["top", "middle", "bottom"]).optional(),
  lineHeight: z.number().min(0.6).max(4).default(1.2),
  letterSpacing: finite.default(0),
  uppercase: z.boolean().default(false),
  /** Interpret semicolons in customer supplied text as line breaks. */
  semicolonNewLines: z.boolean().optional(),
  /** Scale text to use the available box height based on the current line count. */
  flexText: z.boolean().optional(),
  /** Runtime link group assigned while applying a multi-target customer text field. */
  linkedTextGroup: id.optional(),
  /**
   * "Boxed letters" style: every character sits centred in its own square cell with a background
   * and/or outline. Cells are sized from the font size, so layout needs no font metrics.
   */
  boxes: z
    .object({
      fill: hexColor.nullable(),
      stroke: hexColor.nullable(),
      strokeWidth: z.number().min(0).max(50).default(2),
      /** "square" cells, or "tall" cells 1.5× as high as they are wide. */
      shape: z.enum(["square", "tall"]).default("square"),
      /** Space around the glyph, as a fraction of the font size (cell width = fontSize × (1 + 2 × padding)). */
      padding: z.number().min(0).max(1).default(0.15),
      /** Gap between cells, in canvas units. */
      gap: z.number().min(0).max(500).default(4),
      radius: z.number().min(0).max(500).default(0),
    })
    .optional(),
});

export const QR_EC_LEVELS = ["L", "M", "Q", "H"] as const;

export const qrElement = z.object({
  ...base,
  type: z.literal("qr"),
  content: z.string().max(1200),
  foreground: hexColor,
  background: hexColor.nullable(),
  errorCorrection: z.enum(QR_EC_LEVELS).default("M"),
  /** Quiet zone in modules (spec recommends 4). */
  quietZone: z.number().int().min(0).max(8).default(4),
});

/** Customer adjustments of a photo inside its fixed frame. */
export const imageCrop = z.object({
  zoom: z.number().min(1).max(5).default(1),
  /** Pan as a fraction of the available overflow, -1 (left/top) to 1 (right/bottom). */
  x: z.number().min(-1).max(1).default(0),
  y: z.number().min(-1).max(1).default(0),
  rotate: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
  flipX: z.boolean().default(false),
  /** Intrinsic width/height of the photo (set server-side from the upload) for exact fitting and panning. */
  aspect: z.number().positive().max(100).optional(),
});
export type ImageCrop = z.infer<typeof imageCrop>;

export const UPLOAD_REF = /^upload:[0-9a-f-]{36}$/;

export const imageElement = z.object({
  ...base,
  type: z.literal("image"),
  /**
   * https URL, a same-origin path, or a reference to a customer upload ("upload:<id>").
   * data: and javascript: URLs are rejected; exporters resolve upload references themselves.
   */
  src: z
    .string()
    .max(2048)
    .refine(
      (v) => v === "" || v.startsWith("/") || v.startsWith("https://") || UPLOAD_REF.test(v),
      "Images must use https, a site path or an upload",
    ),
  fit: z.enum(["cover", "contain"]).default("cover"),
  crop: imageCrop.optional(),
  /**
   * Frame shape the photo is clipped to (default: the element's rectangle). Path data is in the
   * coordinate space of a `viewWidth` × `viewHeight` box and is stretched to the element's size.
   */
  clip: z
    .discriminatedUnion("shape", [
      z.object({ shape: z.literal("rect"), radius: finite.nonnegative().default(0) }),
      z.object({ shape: z.literal("ellipse") }),
      z.object({
        shape: z.literal("path"),
        d: z.string().regex(/^[MmLlHhVvCcSsQqTtAaZz0-9 .,\-eE]{1,20000}$/, "Invalid path data"),
        viewWidth: finite.positive(),
        viewHeight: finite.positive(),
      }),
    ])
    .optional(),
  /** Optional outline drawn on top of the frame shape. */
  frameStroke: hexColor.optional(),
  frameStrokeWidth: finite.nonnegative().optional(),
  /** Shown in previews when no image has been chosen yet. */
  placeholder: z.string().max(40).optional(),
});

/**
 * Month calendar: the month of `date` laid out as a 7-column grid, with `date` itself marked
 * (e.g. a heart around the 14th). Bound to a customer date field, so picking a date redraws it.
 */
export const CALENDAR_MARKERS = ["heart", "circle", "square", "none"] as const;

export const calendarElement = z.object({
  ...base,
  type: z.literal("calendar"),
  /** ISO date (YYYY-MM-DD); empty shows a "Pick a date" placeholder. */
  date: z.string().regex(/^(?:\d{4}-\d{2}-\d{2})?$/, "Use a date like 2027-02-14"),
  fontFamily: z.enum(FONT_FAMILIES).default("sans"),
  /** Day numbers. */
  color: hexColor,
  /** Month and year heading; null hides it. */
  titleColor: hexColor.nullable().default("#171a20"),
  /** Weekday names row; null hides it. */
  weekdayColor: hexColor.nullable().default("#5c5e62"),
  /** Cell outlines; null for no grid. */
  gridColor: hexColor.nullable().default("#171a20"),
  gridWidth: z.number().min(0).max(20).default(1),
  marker: z.enum(CALENDAR_MARKERS).default("heart"),
  markerColor: hexColor.default("#d4202c"),
  /** Filled markers draw the day number in `markerTextColor`. */
  markerFilled: z.boolean().default(false),
  markerTextColor: hexColor.default("#ffffff"),
  weekStart: z.enum(["sunday", "monday"]).default("sunday"),
  uppercase: z.boolean().default(true),
});

export const designElement = z.discriminatedUnion("type", [
  rectElement,
  ellipseElement,
  pathElement,
  textElement,
  qrElement,
  imageElement,
  calendarElement,
]);

export const responsiveSection = z.object({
  id,
  name: z.string().max(60).default("Responsive section"),
  x: finite,
  y: finite,
  width: finite.positive(),
  height: finite.positive(),
  elementIds: z.array(id).min(1).max(500),
  textElementIds: z.array(id).max(500).default([]),
  referenceCharacters: z.number().int().positive().max(2000 * 500).default(1),
  referenceLines: z.number().int().positive().max(2000 * 500).optional(),
});

export const designPage = z.object({
  id,
  name: z.string().max(60).optional(),
  background: hexColor,
  elements: z.array(designElement).max(500),
  sections: z.array(responsiveSection).max(64).default([]),
});

/** A separate, re-laid-out design for another output size. Element ids intentionally match
 * the primary document so the same customer fields can update each size. */
export const designSizeVariant = z.object({
  id,
  label: z.string().min(1).max(60),
  canvas: z.object({ width: finite.positive(), height: finite.positive() }),
  physical: z.object({ width: finite.positive(), height: finite.positive(), unit: z.enum(["mm", "px"]) }),
  bleed: z.number().min(0).max(10).default(0),
  pages: z.array(designPage).length(1),
});

export const designDocument = z
  .object({
    schemaVersion: z.literal(1),
    canvas: z.object({ width: finite.positive(), height: finite.positive() }),
    physical: z.object({ width: finite.positive(), height: finite.positive(), unit: z.enum(["mm", "px"]) }),
    /** Bleed in physical units (mm), added around the trim when exporting for print. */
    bleed: z.number().min(0).max(10).default(0),
    pages: z.array(designPage).min(1).max(64),
    /** SIZES = one-page artwork with alternate size layouts; PAGES = multiple pages at one size. */
    variantMode: z.enum(["SIZES", "PAGES"]).optional(),
    sizeVariants: z.array(designSizeVariant).max(20).optional(),
  })
  .superRefine((doc, ctx) => {
    // The drawing area must have the same proportions as the paper/screen size, otherwise
    // exports would be stretched or come out at the wrong size.
    const canvasRatio = doc.canvas.width / doc.canvas.height;
    const physicalRatio = doc.physical.width / doc.physical.height;
    if (Math.abs(canvasRatio - physicalRatio) / physicalRatio > 0.005) {
      ctx.addIssue({ code: "custom", message: "Canvas proportions must match the physical size", path: ["canvas"] });
    }
    if (doc.variantMode === "SIZES" && doc.pages.length !== 1) {
      ctx.addIssue({ code: "custom", message: "A size-variation template must have one page per size", path: ["pages"] });
    }
    if (doc.variantMode === "PAGES" && (doc.sizeVariants?.length ?? 0) > 0) {
      ctx.addIssue({ code: "custom", message: "Multi-page templates use one fixed size", path: ["sizeVariants"] });
    }
    (doc.sizeVariants ?? []).forEach((variant, vi) => {
      const ratio = variant.canvas.width / variant.canvas.height;
      const physicalVariantRatio = variant.physical.width / variant.physical.height;
      if (Math.abs(ratio - physicalVariantRatio) / physicalVariantRatio > 0.005) {
        ctx.addIssue({ code: "custom", message: "Canvas proportions must match the physical size", path: ["sizeVariants", vi, "canvas"] });
      }
    });
    const ids = new Set<string>();
    doc.pages.forEach((p, pi) =>
      p.elements.forEach((el, ei) => {
        if (ids.has(el.id)) {
          ctx.addIssue({ code: "custom", message: `Duplicate element id ${el.id}`, path: ["pages", pi, "elements", ei, "id"] });
        }
        ids.add(el.id);
      }),
    );
  });

export type DesignDocument = z.infer<typeof designDocument>;
export type DesignPage = z.infer<typeof designPage>;
export type DesignSizeVariant = z.infer<typeof designSizeVariant>;
export type DesignElement = z.infer<typeof designElement>;
export type TextElement = z.infer<typeof textElement>;
export type QrElement = z.infer<typeof qrElement>;
export type CalendarElement = z.infer<typeof calendarElement>;
export type DesignDocumentInput = z.input<typeof designDocument>;

export function findElement(doc: DesignDocument, elementId: string): DesignElement | undefined {
  for (const page of doc.pages) {
    const found = page.elements.find((e) => e.id === elementId);
    if (found) return found;
  }
  return undefined;
}
