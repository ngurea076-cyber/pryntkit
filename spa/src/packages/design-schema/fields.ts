import { z } from "zod";
import { type DesignDocument, type DesignElement, findElement, hexColor, imageCrop, textSpanStyle } from "./document.js";
import { QR_CONTENT_TYPES, validateQrContent } from "./qr.js";

/**
 * Editable fields: the ONLY way a customer can change a design. Each field targets explicit
 * element properties chosen by the template designer; everything else is locked.
 */

export const FIELD_TYPES = ["text", "multiline", "richtext", "date", "color", "select", "checkbox", "qr", "image"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const richTextPayload = z.object({ text: z.string().max(2000), spans: z.array(textSpanStyle).max(2000) });
export type RichTextPayload = z.infer<typeof richTextPayload>;
export function parseRichTextValue(value: string): RichTextPayload {
  try {
    const parsed = richTextPayload.safeParse(JSON.parse(value));
    if (parsed.success) return parsed.data;
  } catch { /* Plain text is accepted for existing field defaults. */ }
  return { text: value, spans: [] };
}
export function serializeRichTextValue(value: RichTextPayload): string { return JSON.stringify(value); }

/** Convert simple asterisk emphasis into formatted spans while preserving line breaks. */
export interface MarkedTextPayload extends RichTextPayload { markedRanges: Array<{ start: number; end: number }> }

/** Remove admin-authored *markers*, remap existing styles, and apply the admin's marker style to marked words. */
export function parseMarkedText(
  value: string,
  existingSpans: RichTextPayload["spans"] = [],
  markerStyle: Omit<RichTextPayload["spans"][number], "start" | "end"> = {},
): MarkedTextPayload {
  const characters: Array<{ char: string; style: Omit<RichTextPayload["spans"][number], "start" | "end"> }> = [];
  const markedRanges: MarkedTextPayload["markedRanges"] = [];
  const styleAt = (index: number) => {
    const style: Omit<RichTextPayload["spans"][number], "start" | "end"> = {};
    for (const span of existingSpans) if (span.start <= index && index < span.end) {
      if (span.color) style.color = span.color;
      if (span.fontSize) style.fontSize = span.fontSize;
      if (span.fontWeight) style.fontWeight = span.fontWeight;
      if (span.italic !== undefined) style.italic = span.italic;
    }
    return style;
  };
  for (let index = 0; index < value.length;) {
    const end = value[index] === "*" ? value.indexOf("*", index + 1) : -1;
    if (end <= index + 1 || /\s/.test(value[index + 1] ?? "") || /\s/.test(value[end - 1] ?? "")) {
      characters.push({ char: value[index]!, style: styleAt(index) });
      index++;
      continue;
    }
    const rangeStart = characters.length;
    for (let source = index + 1; source < end; source++) characters.push({ char: value[source]!, style: { ...styleAt(source), ...markerStyle } });
    if (characters.length > rangeStart) markedRanges.push({ start: rangeStart, end: characters.length });
    index = end + 1;
  }
  const text = characters.map((item) => item.char).join("");
  const spans: RichTextPayload["spans"] = [];
  const same = (a: typeof characters[number]["style"], b: typeof characters[number]["style"]) => a.color === b.color && a.fontSize === b.fontSize && a.fontWeight === b.fontWeight && a.italic === b.italic;
  for (let start = 0; start < characters.length;) {
    const style = characters[start]!.style;
    let end = start + 1;
    while (end < characters.length && same(style, characters[end]!.style)) end++;
    if (style.color || style.fontSize !== undefined || style.fontWeight !== undefined || style.italic !== undefined) spans.push({ start, end, ...style });
    start = end;
  }
  return { text, spans, markedRanges };
}

export const SEMICOLON_NEW_LINE_HELP = "Separate each item with a semicolon (;) to put it on a new line.";
export const MARKED_TEXT_HELP = "Wrap words in *asterisks* to apply the formatting set in the template.";

/** Properties a field may write, per element type. */
export const EDITABLE_PROPERTIES = {
  text: ["text", "color", "visible"],
  rect: ["fill", "stroke", "visible"],
  ellipse: ["fill", "stroke", "visible"],
  path: ["fill", "stroke", "visible"],
  qr: ["content", "foreground", "visible"],
  image: ["src", "visible"],
  calendar: ["date", "markerColor", "visible"],
} as const satisfies Record<DesignElement["type"], readonly string[]>;

const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{0,40}$/, "Field keys are lowercase letters, digits and _");

export const fieldTarget = z.object({
  elementId: z.string().min(1).max(64),
  property: z.enum(["text", "color", "fill", "stroke", "content", "foreground", "src", "visible", "date", "markerColor"]),
});

export const templateField = z.object({
  key: fieldKey,
  label: z.string().min(1).max(60),
  type: z.enum(FIELD_TYPES),
  targets: z.array(fieldTarget).min(1).max(20),
  default: z.string().max(2000),
  /** Keep the template's existing text visible until the customer supplies a replacement. */
  defaultAsCanvasPlaceholder: z.boolean().optional(),
  help: z.string().max(200).optional(),
  required: z.boolean().default(false),
  maxLength: z.number().int().min(1).max(2000).optional(),
  maxLines: z.number().int().min(1).max(40).optional(),
  options: z.array(z.object({ value: z.string().max(200), label: z.string().max(60) })).max(50).optional(),
  /** Restrict colour choices to this palette (brand rules). */
  allowedColors: z.array(hexColor).max(24).optional(),
  dateFormat: z.enum(["full", "long", "medium"]).optional(),
  qrTypes: z.array(z.enum(QR_CONTENT_TYPES)).min(1).optional(),
  /** Show this field only when another checkbox/select field has a given value. */
  visibleWhen: z.object({ field: fieldKey, equals: z.string() }).optional(),
  /** Expose AI writing suggestions only on fields explicitly enabled by the template author. */
  aiEnabled: z.boolean().optional(),
  group: z.string().max(40).optional(),
  /** Customer form layout for fields sharing a group name. */
  layoutColumns: z.number().int().min(1).max(3).optional(),
  layoutGap: z.number().int().min(0).max(48).optional(),
  allowLayoutChoice: z.boolean().optional(),
  /** Customer editor step. Omitted values belong to the first step. */
  step: z.number().int().min(1).max(10).optional(),
});

export const templateFields = z.array(templateField).max(100);

export type TemplateField = z.infer<typeof templateField>;
export type TemplateFieldInput = z.input<typeof templateField>;
export type FieldValues = Record<string, string>;

/** Image field value: an account upload reference or a browser-session guest image. */
export const imageValue = z.union([
  z.object({ upload: z.uuid() }).extend(imageCrop.shape),
  z.object({
    dataUrl: z.string().max(2_200_000).regex(/^data:image\/(?:webp|png|jpeg);base64,/),
    width: z.number().int().positive().max(2400),
    height: z.number().int().positive().max(2400),
  }).extend(imageCrop.shape),
]);
export type ImageValue = z.infer<typeof imageValue>;

export function isInlineImageValue(value: ImageValue): value is Extract<ImageValue, { dataUrl: string }> {
  return typeof (value as { dataUrl?: unknown }).dataUrl === "string";
}

export function parseImageValue(value: string): ImageValue | null {
  if (!value) return null;
  try {
    const parsed = imageValue.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Upload ids referenced by a set of values (ownership must be checked server-side). */
export function referencedUploads(fields: TemplateField[], values: FieldValues): string[] {
  return fields
    .filter((f) => f.type === "image")
    .map((f) => {
      const value = parseImageValue(values[f.key] ?? "");
      return value && !isInlineImageValue(value) ? value.upload : undefined;
    })
    .filter((id): id is string => !!id);
}

/** Ensures fields only target existing elements and properties allowed for that element type. */
export function checkFieldTargets(doc: DesignDocument, fields: TemplateField[]): string[] {
  const problems: string[] = [];
  const keys = new Set<string>();
  for (const f of fields) {
    if (keys.has(f.key)) problems.push(`Duplicate field key "${f.key}"`);
    keys.add(f.key);
    for (const t of f.targets) {
      const el = findElement(doc, t.elementId);
      if (!el) {
        problems.push(`Field "${f.key}" targets missing element "${t.elementId}"`);
        continue;
      }
      const allowed = EDITABLE_PROPERTIES[el.type] as readonly string[];
      if (!allowed.includes(t.property)) {
        problems.push(`Field "${f.key}" cannot edit "${t.property}" on a ${el.type} element`);
      }
    }
    if (f.visibleWhen && !fields.some((o) => o.key === f.visibleWhen!.field)) {
      problems.push(`Field "${f.key}" depends on unknown field "${f.visibleWhen.field}"`);
    }
  }
  return problems;
}

export function defaultValues(fields: TemplateField[]): FieldValues {
  return Object.fromEntries(fields.map((f) => [f.key, f.defaultAsCanvasPlaceholder ? "" : f.default]));
}

export function isFieldVisible(field: TemplateField, values: FieldValues): boolean {
  return !field.visibleWhen || values[field.visibleWhen.field] === field.visibleWhen.equals;
}

export interface ValidationResult {
  values: FieldValues;
  errors: Record<string, string>;
}

/**
 * Validates customer input against field rules. Unknown keys are rejected — clients can never
 * write properties the template designer did not expose.
 */
export function validateValues(fields: TemplateField[], input: Record<string, unknown>): ValidationResult {
  const errors: Record<string, string> = {};
  const values: FieldValues = {};
  const byKey = new Map(fields.map((f) => [f.key, f]));

  for (const key of Object.keys(input)) {
    if (!byKey.has(key)) errors[key] = "This field can't be edited";
  }

  for (const field of fields) {
    const raw = input[field.key];
    const value = raw === undefined ? (field.defaultAsCanvasPlaceholder ? "" : field.default) : raw;
    if (typeof value !== "string") {
      errors[field.key] = "Invalid value";
      continue;
    }
    values[field.key] = value;
    const active = isFieldVisible(field, { ...defaultValues(fields), ...(input as FieldValues) });
    if (!active) continue;

    const content = field.type === "richtext" ? parseRichTextValue(value).text : value;
    if (field.required && !content.trim()) {
      errors[field.key] = `${field.label} is required`;
      continue;
    }
    switch (field.type) {
      case "text":
      case "multiline": {
        if (field.type === "text" && /[\r\n]/.test(value)) errors[field.key] = "Use a single line";
        else if (field.maxLength && value.length > field.maxLength) {
          errors[field.key] = `Keep it under ${field.maxLength} characters`;
        } else if (field.maxLines && value.split("\n").length > field.maxLines) {
          errors[field.key] = `Use at most ${field.maxLines} lines`;
        }
        break;
      }
      case "richtext": {
        const rich = parseRichTextValue(value);
        if (field.maxLength && rich.text.length > field.maxLength) errors[field.key] = `Keep it under ${field.maxLength} characters`;
        else if (field.maxLines && rich.text.split("\n").length > field.maxLines) errors[field.key] = `Use at most ${field.maxLines} lines`;
        break;
      }
      case "date":
        if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) errors[field.key] = "Choose a valid date";
        else if (value && Number.isNaN(Date.parse(`${value}T00:00:00Z`))) errors[field.key] = "Choose a valid date";
        break;
      case "color":
        if (!hexColor.safeParse(value).success) errors[field.key] = "Choose a valid colour";
        else if (field.allowedColors && !field.allowedColors.map((c) => c.toLowerCase()).includes(value.toLowerCase())) {
          errors[field.key] = "Choose one of the template's colours";
        }
        break;
      case "select":
        if (!field.options?.some((o) => o.value === value)) errors[field.key] = "Choose one of the options";
        break;
      case "checkbox":
        if (value !== "true" && value !== "false") errors[field.key] = "Invalid value";
        break;
      case "image":
        if (value && !parseImageValue(value)) errors[field.key] = "Choose a valid image";
        break;
      case "qr": {
        if (!value.trim() && !field.required) break;
        const result = validateQrContent(value, field.qrTypes ?? QR_CONTENT_TYPES);
        if (!result.ok) errors[field.key] = result.error;
        break;
      }
    }
  }
  return { values, errors };
}

export function formatDateValue(iso: string, style: "full" | "long" | "medium" = "long"): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Intl.DateTimeFormat("en-KE", { dateStyle: style, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

/**
 * Produces the customer's design: a copy of the template document with field values applied.
 * Values must already have passed `validateValues`.
 */
export function applyFields(doc: DesignDocument, fields: TemplateField[], values: FieldValues): DesignDocument {
  const out = structuredClone(doc);
  const index = new Map<string, DesignElement>();
  out.pages.forEach((p) => p.elements.forEach((e) => index.set(e.id, e)));

  for (const field of fields) {
    const raw = values[field.key] ?? (field.defaultAsCanvasPlaceholder ? "" : field.default);
    const value = field.type === "date" ? formatDateValue(raw, field.dateFormat) : raw;
    const linkedTargets = field.targets.filter((target) => target.property === "text");
    const linkedTextGroup = linkedTargets.length > 1 ? field.key.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 64) : undefined;
    for (const target of field.targets) {
      const el = index.get(target.elementId) as (DesignElement & Record<string, unknown>) | undefined;
      if (!el) continue;
      if (el.type === "text" && linkedTextGroup) el.linkedTextGroup = linkedTextGroup;
      // The saved template text is a visual prompt on the canvas; keep it until the customer
      // actually enters replacement text. The corresponding form value intentionally starts empty.
      if (field.defaultAsCanvasPlaceholder && target.property === "text" && !(field.type === "richtext" ? parseRichTextValue(raw).text : raw).trim()) continue;
      if (target.property === "visible") el.visible = value === "true";
      // Calendars take the raw ISO date, not the formatted text.
      else if (target.property === "date") el.date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
      else if (field.type === "image" && target.property === "src") {
        const img = parseImageValue(value);
        el.src = img ? (isInlineImageValue(img) ? img.dataUrl : `upload:${img.upload}`) : "";
        if (img) el.crop = { zoom: img.zoom, x: img.x, y: img.y, rotate: img.rotate, flipX: img.flipX, aspect: img.aspect };
      } else if ((field.type === "text" || field.type === "multiline" || field.type === "richtext") && target.property === "text" && el.type === "text" && value.includes("*")) {
        const authoredText = parseMarkedText(el.text, el.textSpanStyles ?? []);
        const firstMarked = authoredText.markedRanges[0];
        const styleRange = firstMarked && authoredText.spans.find((span) => span.start < firstMarked.end && span.end > firstMarked.start);
        const markerStyle = {
          color: styleRange?.color ?? el.color,
          fontSize: styleRange?.fontSize ?? el.fontSize,
          fontWeight: styleRange?.fontWeight ?? el.fontWeight,
          italic: styleRange?.italic ?? el.italic,
        };
        const rich = field.type === "richtext" ? parseRichTextValue(raw) : { text: value, spans: [] };
        const formatted = parseMarkedText(rich.text, rich.spans, markerStyle);
        el.text = formatted.text;
        el.textSpanStyles = formatted.spans.length ? formatted.spans : undefined;
      } else if (field.type === "richtext" && target.property === "text" && el.type === "text") {
        const rich = parseRichTextValue(raw);
        el.text = rich.text;
        el.textSpanStyles = rich.spans.length ? rich.spans : undefined;
      } else el[target.property] = value;
    }
  }
  return out;
}
