import { imageUrl } from "@/lib/export";
import { BLEND_MODES, EDITABLE_PROPERTIES, FONT_FAMILIES, FONT_LABELS, MARKED_TEXT_HELP, SEMICOLON_NEW_LINE_HELP, type DesignElement, type DesignPage } from "@pryntkit/design-schema";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { AiWrite } from "@/components/ai/ai-write";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { Button } from "@pryntkit/ui/components/button";
import { AlignCenter, AlignLeft, AlignRight, Bold, Frame, ImagePlus, Italic, List, ListOrdered } from "lucide-react";
import { useId, useState } from "react";
import { AlignPanel } from "./align-panel";
import { AssetPicker } from "./asset-picker";
import { FrameShapePicker } from "./frame-shape-picker";
import { ColorLinkNote, ColorLinkPanel } from "./color-link-panel";
import { useStore } from "zustand";
import { type BuilderStore, uniqueId } from "./builder-store";
import { boxedSize } from "@pryntkit/renderer";

const sel = "h-9 w-full rounded-md bg-secondary px-2 text-sm";
type TextElement = Extract<DesignElement, { type: "text" }>;
type TextSpanStyle = NonNullable<TextElement["textSpanStyles"]>[number];
type SpanFormat = Pick<TextSpanStyle, "color" | "fontSize" | "fontWeight" | "italic">;

function spanStylesForRange(text: string, spans: TextElement["textSpanStyles"], start: number, end: number, patch: SpanFormat): TextSpanStyle[] {
  const characters: SpanFormat[] = Array.from({ length: text.length }, () => ({}));
  for (const span of spans ?? []) {
    for (let index = Math.max(0, span.start); index < Math.min(text.length, span.end); index++) {
      characters[index] = { ...characters[index], ...(span.color ? { color: span.color } : {}), ...(span.fontSize ? { fontSize: span.fontSize } : {}), ...(span.fontWeight ? { fontWeight: span.fontWeight } : {}), ...(span.italic !== undefined ? { italic: span.italic } : {}) };
    }
  }
  for (let index = Math.max(0, start); index < Math.min(text.length, end); index++) characters[index] = { ...characters[index], ...patch };
  const out: TextSpanStyle[] = [];
  let runStart = 0;
  const same = (a: SpanFormat, b: SpanFormat) => a.color === b.color && a.fontSize === b.fontSize && a.fontWeight === b.fontWeight && a.italic === b.italic;
  while (runStart < characters.length) {
    const style = characters[runStart]!;
    let runEnd = runStart + 1;
    while (runEnd < characters.length && same(style, characters[runEnd]!)) runEnd++;
    if (style.color || style.fontSize !== undefined || style.fontWeight || style.italic !== undefined) out.push({ start: runStart, end: runEnd, ...style });
    runStart = runEnd;
  }
  return out;
}

function remapTextSpans(text: string, nextText: string, spans: TextElement["textSpanStyles"]): TextElement["textSpanStyles"] {
  if (!spans?.length) return undefined;
  let prefix = 0;
  while (prefix < text.length && prefix < nextText.length && text[prefix] === nextText[prefix]) prefix++;
  let suffix = 0;
  while (suffix < text.length - prefix && suffix < nextText.length - prefix && text[text.length - 1 - suffix] === nextText[nextText.length - 1 - suffix]) suffix++;
  const oldEnd = text.length - suffix;
  const nextEnd = nextText.length - suffix;
  const delta = nextEnd - oldEnd;
  return spans.map((span) => {
    if (span.end <= prefix) return span;
    if (span.start >= oldEnd) return { ...span, start: span.start + delta, end: span.end + delta };
    const start = span.start < prefix ? span.start : prefix;
    const end = span.end > oldEnd ? span.end + delta : Math.max(start + 1, span.end + delta);
    return { ...span, start, end };
  }).map((span) => ({ ...span, end: Math.min(span.end, nextText.length) })).filter((span) => span.end > span.start);
}

function spanFormatAt(el: TextElement, index: number): SpanFormat {
  const format: SpanFormat = { color: el.color, fontSize: el.fontSize, fontWeight: el.fontWeight, italic: el.italic };
  for (const span of el.textSpanStyles ?? []) if (span.start <= index && index < span.end) Object.assign(format, span);
  return format;
}

function listSelection(text: string, spans: TextElement["textSpanStyles"], start: number, end: number, kind: "bullet" | "number"): { text: string; spans?: TextElement["textSpanStyles"]; selection: [number, number] } {
  const blockStart = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const nextNewline = text.indexOf("\n", end);
  const blockEnd = nextNewline < 0 ? text.length : nextNewline;
  const block = text.slice(blockStart, blockEnd);
  const lines = block.split("\n");
  const prefixPattern = /^\s*(?:[•*-]\s+|\d+[.)]\s+)/;
  const alreadyListed = lines.filter((line) => line.trim()).length > 0 && lines.filter((line) => line.trim()).every((line) => kind === "bullet" ? /^\s*[•*-]\s+/.test(line) : /^\s*\d+[.)]\s+/.test(line));
  const oldStyles: Array<SpanFormat | undefined> = Array.from({ length: text.length });
  for (const span of spans ?? []) {
    for (let i = Math.max(0, span.start); i < Math.min(text.length, span.end); i++) {
      oldStyles[i] = { ...(oldStyles[i] ?? {}), ...(span.color ? { color: span.color } : {}), ...(span.fontSize ? { fontSize: span.fontSize } : {}), ...(span.fontWeight ? { fontWeight: span.fontWeight } : {}), ...(span.italic !== undefined ? { italic: span.italic } : {}) };
    }
  }
  const mappedStyles: Array<SpanFormat | undefined> = [];
  const outputLines = lines.map((line, lineIndex) => {
    const lineOffset = blockStart + lines.slice(0, lineIndex).reduce((sum, part) => sum + part.length + 1, 0);
    const existing = prefixPattern.exec(line);
    const removePrefix = alreadyListed || !!existing;
    const contentStart = removePrefix && existing ? existing[0].length : 0;
    const content = line.slice(contentStart);
    if (!content.trim()) {
      for (let i = 0; i < line.length; i++) mappedStyles.push(oldStyles[lineOffset + i]);
      if (lineIndex < lines.length - 1) mappedStyles.push(oldStyles[lineOffset + line.length]);
      return line;
    }
    const marker = alreadyListed ? "" : kind === "bullet" ? "• " : `${lineIndex + 1}. `;
    for (let i = 0; i < marker.length; i++) mappedStyles.push(undefined);
    for (let i = contentStart; i < line.length; i++) {
      mappedStyles.push(oldStyles[lineOffset + i]);
    }
    if (lineIndex < lines.length - 1) mappedStyles.push(oldStyles[lineOffset + line.length]);
    return `${marker}${content}`;
  });
  const replacement = outputLines.join("\n");
  const result = `${text.slice(0, blockStart)}${replacement}${text.slice(blockEnd)}`;
  const nextSpans: NonNullable<TextElement["textSpanStyles"]> = [];
  let index = 0;
  while (index < mappedStyles.length) {
    const style = mappedStyles[index];
    let endIndex = index + 1;
    const same = (a?: SpanFormat, b?: SpanFormat) => a?.color === b?.color && a?.fontSize === b?.fontSize && a?.fontWeight === b?.fontWeight && a?.italic === b?.italic;
    while (endIndex < mappedStyles.length && same(style, mappedStyles[endIndex])) endIndex++;
    if (style && (style.color || style.fontSize !== undefined || style.fontWeight || style.italic !== undefined)) nextSpans.push({ start: blockStart + index, end: blockStart + endIndex, ...style });
    index = endIndex;
  }
  // Keep styles outside the edited block and shift later ranges by the block's length change.
  const delta = replacement.length - (blockEnd - blockStart);
  const adjusted = [
    ...(spans ?? []).filter((span) => span.start < blockStart).map((span) => ({ ...span, end: Math.min(span.end, blockStart) })).filter((span) => span.end > span.start),
    ...nextSpans,
    ...(spans ?? []).filter((span) => span.end > blockEnd).map((span) => ({ ...span, start: Math.max(span.start, blockEnd) + delta, end: span.end + delta })).filter((span) => span.end > span.start),
  ];
  return { text: result, spans: adjusted.length ? adjusted : undefined, selection: [blockStart, blockStart + replacement.length] };
}

function Num({ label, value, onChange, step = 1, min, max }: { label: string; value: number | undefined; onChange: (v: number) => void; step?: number; min?: number; max?: number }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Input
        id={id}
        type="number"
        step={step}
        min={min}
        max={max}
        value={Number.isFinite(value) ? Math.round((value ?? 0) * 100) / 100 : ""}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(n)) onChange(min !== undefined ? Math.max(min, max !== undefined ? Math.min(max, n) : n) : n);
        }}
        className="h-9"
      />
    </div>
  );
}

function Color({ label, value, onChange, allowNone }: { label: string; value: string | null | undefined; onChange: (v: string | null) => void; allowNone?: boolean }) {
  const id = useId();
  const v = value ?? null;
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={`${label} picker`} value={v ?? "#ffffff"} disabled={v === null} onChange={(e) => onChange(e.target.value)} className="h-9 w-10 rounded" />
        <Input id={id} value={v ?? ""} placeholder={allowNone ? "none" : ""} maxLength={7} className="h-9 font-mono" onChange={(e) => (/^#[0-9a-fA-F]{6}$/.test(e.target.value) ? onChange(e.target.value) : e.target.value === "" && allowNone ? onChange(null) : undefined)} />
        {allowNone && (
          <button type="button" className="text-xs underline" onClick={() => onChange(v === null ? "#171a20" : null)}>
            {v === null ? "Add" : "None"}
          </button>
        )}
      </div>
    </div>
  );
}

type ImageEl = Extract<DesignElement, { type: "image" }>;

/**
 * Turns a shape into a customer photo frame of the same shape, in place (same id and layer).
 * Field links that don't apply to photos (fill, outline colour) are dropped.
 */
export function shapeToFrame(store: BuilderStore, page: number, id: string) {
  store.getState().apply((s) => {
    const els = s.doc.pages[page]!.elements;
    const i = els.findIndex((e) => e.id === id);
    const el = els[i];
    if (!el || (el.type !== "rect" && el.type !== "ellipse" && el.type !== "path")) return s;
    const clip: ImageEl["clip"] =
      el.type === "ellipse" ? { shape: "ellipse" } : el.type === "rect" ? { shape: "rect", radius: el.radius ?? 0 } : { shape: "path", d: el.d, viewWidth: el.view?.width ?? el.width, viewHeight: el.view?.height ?? el.height };
    // Path strokes in view units become canvas units on the frame.
    const strokeScale = el.type === "path" && el.view ? Math.sqrt((el.width / el.view.width) * (el.height / el.view.height)) : 1;
    const frame: ImageEl = {
      id: el.id, type: "image", x: el.x, y: el.y, width: el.width, height: el.height,
      ...(el.rotation ? { rotation: el.rotation } : {}), ...(el.opacity !== undefined ? { opacity: el.opacity } : {}), ...(el.groupId ? { groupId: el.groupId } : {}),
      src: "", fit: "cover", placeholder: "Add your photo", clip,
      ...(el.stroke && el.strokeWidth ? { frameStroke: el.stroke, frameStrokeWidth: el.strokeWidth * strokeScale } : {}),
    };
    els[i] = frame;
    const allowed = EDITABLE_PROPERTIES.image as readonly string[];
    for (const f of s.fields) f.targets = f.targets.filter((t) => t.elementId !== id || allowed.includes(t.property));
    s.fields = s.fields.filter((f) => f.targets.length > 0);
    return s;
  });
}

/** Puts a customer photo frame directly under an artwork image (e.g. a PNG frame with a transparent window). */
export function addPhotoBehind(store: BuilderStore, page: number, id: string) {
  store.getState().apply((s) => {
    const els = s.doc.pages[page]!.elements;
    const i = els.findIndex((e) => e.id === id);
    const art = els[i];
    if (!art) return s;
    const frame: ImageEl = {
      id: uniqueId(s.doc, "photo"), type: "image", x: art.x, y: art.y, width: art.width, height: art.height,
      ...(art.rotation ? { rotation: art.rotation } : {}), ...(art.groupId ? { groupId: art.groupId } : {}),
      src: "", fit: "cover", placeholder: "Add your photo",
    };
    els.splice(i, 0, frame);
    queueMicrotask(() => store.getState().select(frame.id));
    return s;
  });
}

const canFrame = (el: DesignElement) => (el.type === "rect" || el.type === "ellipse" || el.type === "path") && el.width >= 10 && el.height >= 10;

export function PropertiesPanel({ store, templateTitle }: { store: BuilderStore; templateTitle?: string }) {
  const doc = useStore(store, (s) => s.doc);
  const page = useStore(store, (s) => s.page);
  const selectedId = useStore(store, (s) => s.selectedId);
  const selectedCount = useStore(store, (s) => s.selectedIds.length);
  const fields = useStore(store, (s) => s.fields);
  const el = doc.pages[page]?.elements.find((e) => e.id === selectedId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [textSelection, setTextSelection] = useState<[number, number]>([0, 0]);
  const up = (patch: Partial<DesignElement>) => el && store.getState().updateElement(el.id, patch);
  const toggleSemicolonLines = (enabled: boolean) => {
    if (!el || el.type !== "text") return;
    store.getState().apply((s) => {
      const current = s.doc.pages[page]!.elements.find((item) => item.id === el.id);
      if (current?.type === "text") current.semicolonNewLines = enabled;
      const linkedField = s.fields.find((field) => field.targets.some((target) => target.elementId === el.id && target.property === "text"));
      if (linkedField) {
        if (enabled && !linkedField.help?.includes(SEMICOLON_NEW_LINE_HELP)) {
          linkedField.help = linkedField.help ? `${linkedField.help} ${SEMICOLON_NEW_LINE_HELP}` : SEMICOLON_NEW_LINE_HELP;
        } else if (!enabled && linkedField.help?.includes(SEMICOLON_NEW_LINE_HELP)) {
          const help = linkedField.help.replace(SEMICOLON_NEW_LINE_HELP, "").trim();
          linkedField.help = help || undefined;
        }
      }
      return s;
    }, `semicolon-lines:${el.id}`);
  };

  if (selectedCount > 1) {
    return (
      <div className="grid gap-4">
        <AlignPanel store={store} />
        <ColorLinkPanel store={store} />
        <p className="text-xs text-muted-foreground">
          Drag to move them together · arrows nudge · Ctrl+G groups · Ctrl+Shift+G ungroups · Delete removes. Double-click an item inside a group to edit it on its own.
        </p>
      </div>
    );
  }

  if (!el) {
    const p = doc.pages[page] as DesignPage | undefined;
    return (
      <div className="grid gap-4">
        <p className="text-sm font-medium">Page {page + 1}</p>
        {p && (
          <Color
            label="Background"
            value={p.background}
            onChange={(v) =>
              v &&
              store.getState().apply((s) => {
                s.doc.pages[page]!.background = v;
                return s;
              }, "page-bg")
            }
          />
        )}
        <p className="text-xs text-muted-foreground">
          {doc.physical.width} × {doc.physical.height} {doc.physical.unit}
          {doc.physical.unit === "mm" && ` · ${doc.bleed} mm bleed`}. Select an element to edit it.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <AlignPanel store={store} />
      <p className="text-sm font-medium capitalize">
        {el.type === "rect" ? "Rectangle" : el.type === "ellipse" ? "Ellipse" : el.type === "qr" ? "QR code" : el.type === "image" ? "Photo frame / image" : el.type === "calendar" ? "Calendar" : el.type} <span className="font-mono text-xs text-muted-foreground">{el.id}</span>
      </p>
      {page === 0 && (
        <div className="grid gap-1 rounded-md bg-surface p-3">
          <Label className="font-normal">
            <Checkbox checked={!!el.repeatOnPages} onCheckedChange={(checked) => up({ repeatOnPages: checked === true })} />
            Repeat on every page after page 1
          </Label>
          <p className="pl-6 text-xs text-muted-foreground">Use this for footer details and page numbers. Leave it off for first-page-only headers.</p>
        </div>
      )}
      <ColorLinkNote store={store} el={el} />
      {canFrame(el) && (
        <div className="grid gap-1 rounded-md bg-surface p-3">
          <Button type="button" size="sm" variant="secondary" onClick={() => shapeToFrame(store, page, el.id)}>
            <Frame /> Convert to photo frame
          </Button>
          <p className="text-xs text-muted-foreground">Customers’ photos will fill this exact shape. Then tick “Photo” under Fields.</p>
        </div>
      )}
      {el.type === "image" && el.src && (
        <div className="grid gap-1 rounded-md bg-surface p-3">
          <Button type="button" size="sm" variant="secondary" onClick={() => addPhotoBehind(store, page, el.id)}>
            <Frame /> Use as frame (photo goes behind)
          </Button>
          <p className="text-xs text-muted-foreground">For PNG frames with a see-through window: adds a photo slot under this image. Resize the slot to the window, then tick “Photo” under Fields.</p>
        </div>
      )}

      {el.type === "text" && (
        <>
          <div className="grid gap-1">
            <Label htmlFor="p-text" className="text-xs text-muted-foreground">Text</Label>
            <Textarea id="p-text" rows={3} value={el.text} maxLength={2000} onSelect={(e) => setTextSelection([e.currentTarget.selectionStart, e.currentTarget.selectionEnd])} onChange={(e) => {
              const text = e.target.value;
              const textSpanStyles = remapTextSpans(el.text, text, el.textSpanStyles);
              store.getState().apply((s) => {
                const current = s.doc.pages[page]!.elements.find((item) => item.id === el.id);
                if (current?.type === "text") {
                  current.text = text;
                  current.textSpanStyles = textSpanStyles?.length ? textSpanStyles : undefined;
                }
                const field = s.fields.find((item) => item.targets.some((target) => target.elementId === el.id && target.property === "text"));
                if (field && /\*(?=\S)[^*\n]*\S\*/.test(text) && !field.help?.includes(MARKED_TEXT_HELP)) {
                  field.help = field.help ? `${field.help} ${MARKED_TEXT_HELP}` : MARKED_TEXT_HELP;
                }
                return s;
              });
            }} />
            <div className="grid gap-1">
              <Button type="button" size="sm" variant="secondary" className="w-fit" disabled={el.text.length - (textSelection[1] - textSelection[0]) + 8 > 2000} onClick={() => {
                const [start, end] = textSelection;
                const token = "{{page}}";
                const text = `${el.text.slice(0, start)}${token}${el.text.slice(end)}`;
                const delta = token.length - (end - start);
                const textSpanStyles = el.textSpanStyles?.map((span) => {
                  if (span.end <= start) return span;
                  if (span.start >= end) return { ...span, start: span.start + delta, end: span.end + delta };
                  return { ...span, end: Math.max(span.start + 1, span.end + delta) };
                }).filter((span) => span.end > span.start);
                up({ text, textSpanStyles: textSpanStyles?.length ? textSpanStyles : undefined });
                setTextSelection([start + token.length, start + token.length]);
              }}>Insert page number</Button>
              <p className="text-xs text-muted-foreground">Page number updates in preview and downloads. Mark its layer to repeat it on every page.</p>
            </div>
            <div className="grid gap-1.5 rounded-md bg-surface p-2.5">
              <p className="text-xs text-muted-foreground">Select text above, then apply inline formatting.</p>
              <div className="flex items-center gap-2">
                <button type="button" title="Bold selected text" aria-label="Bold selected text" aria-pressed={textSelection[1] > textSelection[0] && Array.from({ length: textSelection[1] - textSelection[0] }, (_, i) => (spanFormatAt(el, textSelection[0] + i).fontWeight ?? 400) >= 700).every(Boolean)} disabled={textSelection[1] <= textSelection[0]} onMouseDown={(event) => event.preventDefault()} onClick={() => {
                  const [start, end] = textSelection;
                  const isBold = Array.from({ length: end - start }, (_, i) => (spanFormatAt(el, start + i).fontWeight ?? 400) >= 700).every(Boolean);
                  const textSpanStyles = spanStylesForRange(el.text, el.textSpanStyles, start, end, { fontWeight: isBold ? 400 : 700 });
                  up({ textSpanStyles: textSpanStyles.length ? textSpanStyles : undefined });
                }} className="inline-flex size-8 items-center justify-center rounded border bg-background text-sm font-bold disabled:opacity-40">B</button>
                <button type="button" title="Italic selected text" aria-label="Italic selected text" aria-pressed={textSelection[1] > textSelection[0] && Array.from({ length: textSelection[1] - textSelection[0] }, (_, i) => spanFormatAt(el, textSelection[0] + i).italic).every(Boolean)} disabled={textSelection[1] <= textSelection[0]} onMouseDown={(event) => event.preventDefault()} onClick={() => {
                  const [start, end] = textSelection;
                  const isItalic = Array.from({ length: end - start }, (_, i) => spanFormatAt(el, start + i).italic).every(Boolean);
                  const textSpanStyles = spanStylesForRange(el.text, el.textSpanStyles, start, end, { italic: !isItalic });
                  up({ textSpanStyles: textSpanStyles.length ? textSpanStyles : undefined });
                }} className="inline-flex size-8 items-center justify-center rounded border bg-background text-sm italic disabled:opacity-40">I</button>
                <button type="button" title="Bulleted list for selected lines" aria-label="Bulleted list" disabled={textSelection[1] <= textSelection[0]} onMouseDown={(event) => event.preventDefault()} onClick={() => {
                  const result = listSelection(el.text, el.textSpanStyles, textSelection[0], textSelection[1], "bullet");
                  if (result.text.length <= 2000) {
                    up({ text: result.text, textSpanStyles: result.spans });
                    setTextSelection(result.selection);
                  }
                }} className="inline-flex size-8 items-center justify-center rounded border bg-background disabled:opacity-40"><List className="size-4" /></button>
                <button type="button" title="Numbered list for selected lines" aria-label="Numbered list" disabled={textSelection[1] <= textSelection[0]} onMouseDown={(event) => event.preventDefault()} onClick={() => {
                  const result = listSelection(el.text, el.textSpanStyles, textSelection[0], textSelection[1], "number");
                  if (result.text.length <= 2000) {
                    up({ text: result.text, textSpanStyles: result.spans });
                    setTextSelection(result.selection);
                  }
                }} className="inline-flex size-8 items-center justify-center rounded border bg-background disabled:opacity-40"><ListOrdered className="size-4" /></button>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  Size
                  <input type="number" min={1} max={600} step={1} aria-label="Selected text size" disabled={textSelection[1] <= textSelection[0]} value={Math.round(spanFormatAt(el, textSelection[0]).fontSize ?? el.fontSize)} onMouseDown={(event) => event.preventDefault()} onChange={(event) => {
                    const value = Number(event.target.value);
                    if (!Number.isFinite(value) || value < 1 || value > 600) return;
                    const [start, end] = textSelection;
                    const textSpanStyles = spanStylesForRange(el.text, el.textSpanStyles, start, end, { fontSize: value });
                    up({ textSpanStyles: textSpanStyles.length ? textSpanStyles : undefined });
                  }} className="h-7 w-14 rounded border bg-background px-1.5 text-center text-xs disabled:opacity-40" />
                </label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  Colour
                  <input type="color" aria-label="Colour selected text" disabled={textSelection[1] <= textSelection[0]} value={spanFormatAt(el, textSelection[0]).color ?? el.color} onChange={(event) => {
                    const [start, end] = textSelection;
                    const textSpanStyles = spanStylesForRange(el.text, el.textSpanStyles, start, end, { color: event.target.value });
                    up({ textSpanStyles: textSpanStyles.length ? textSpanStyles : undefined });
                  }} className="size-7 cursor-pointer rounded border border-border bg-background p-0.5 disabled:opacity-40" />
                </label>
              </div>
            </div>
            <div className="grid gap-1">
              <Label className="font-normal">
                <Checkbox checked={!!el.semicolonNewLines} onCheckedChange={(value) => toggleSemicolonLines(value === true)} />
                Semicolons start new lines
              </Label>
              <p className="text-xs text-muted-foreground">For a list, enter each item separated by ;. The customer form will explain this when the text is editable.</p>
            </div>
            {(() => {
              // If this text is a customer field, respect that field's limits.
              const field = fields.find((f) => f.targets.some((t) => t.elementId === el.id && t.property === "text"));
              return (
                <AiWrite
                  context={{
                    purpose: "builder",
                    templateTitle,
                    fieldLabel: field?.label ?? "Text on the design",
                    currentValue: el.text,
                    maxLength: field?.maxLength ?? 200,
                    maxLines: field ? (field.type === "multiline" || field.type === "richtext" ? (field.maxLines ?? 3) : 1) : Math.max(1, el.text.split("\n").length),
                  }}
                  onApply={(text) => up({ text })}
                />
              );
            })()}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1">
              <Label htmlFor="p-font" className="text-xs text-muted-foreground">Font</Label>
              <select id="p-font" className={sel} value={el.fontFamily} onChange={(e) => up({ fontFamily: e.target.value as typeof el.fontFamily })}>
                {FONT_FAMILIES.map((family) => <option key={family} value={family}>{FONT_LABELS[family]}</option>)}
              </select>
            </div>
            <div className="grid gap-1">
              <Label htmlFor="p-weight" className="text-xs text-muted-foreground">Weight</Label>
              <select id="p-weight" className={sel} value={el.fontWeight} onChange={(e) => up({ fontWeight: Number(e.target.value) as typeof el.fontWeight })}>
                {[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>
            <Num label="Size" value={el.fontSize} min={4} max={600} onChange={(v) => up({ fontSize: v })} />
            <div className="col-span-2 grid gap-1 rounded-md bg-surface p-2.5">
              <Label className="font-normal"><Checkbox checked={el.flexText ?? false} disabled={!!el.boxes} onCheckedChange={(checked) => up({ flexText: checked === true })} />Flex text size to fill its box</Label>
              <p className="pl-6 text-xs text-muted-foreground">Text grows or shrinks with the number of lines. Admin formatting inside *markers* applies to matching customer text.</p>
            </div>
            <div className="col-span-2 grid gap-1">
              <Label className="text-xs text-muted-foreground">Text alignment</Label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-md bg-secondary p-0.5" role="group" aria-label="Horizontal text alignment">
                  {([
                    ["left", "Align left", AlignLeft],
                    ["center", "Align centre", AlignCenter],
                    ["right", "Align right", AlignRight],
                  ] as const).map(([value, label, Icon]) => (
                    <button key={value} type="button" title={label} aria-label={label} aria-pressed={el.align === value} onClick={() => up({ align: value })} className={`inline-flex size-9 items-center justify-center rounded transition-colors ${el.align === value ? "bg-background text-primary-text shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                      <Icon className="size-4" />
                    </button>
                  ))}
                </div>
                <select aria-label="Vertical text alignment" className="h-9 min-w-28 rounded-md bg-secondary px-2 text-sm" value={el.verticalAlign ?? "top"} onChange={(e) => up({ verticalAlign: e.target.value as NonNullable<typeof el.verticalAlign> })}>
                  <option value="top">Top</option>
                  <option value="middle">Middle</option>
                  <option value="bottom">Bottom</option>
                </select>
                <div className="flex rounded-md bg-secondary p-0.5" role="group" aria-label="Text style">
                  <button type="button" title="Bold" aria-label="Bold" aria-pressed={el.fontWeight >= 700} onClick={() => up({ fontWeight: el.fontWeight >= 700 ? 400 : 700 })} className={`inline-flex size-9 items-center justify-center rounded transition-colors ${el.fontWeight >= 700 ? "bg-background text-primary-text shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                    <Bold className="size-4" />
                  </button>
                  <button type="button" title="Italic" aria-label="Italic" aria-pressed={el.italic} onClick={() => up({ italic: !el.italic })} className={`inline-flex size-9 items-center justify-center rounded transition-colors ${el.italic ? "bg-background text-primary-text shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                    <Italic className="size-4" />
                  </button>
                </div>
              </div>
            </div>
            <Num label="Line height" value={el.lineHeight} step={0.05} min={0.6} max={4} onChange={(v) => up({ lineHeight: v })} />
            <Num label="Letter spacing" value={el.letterSpacing} step={0.5} min={-20} max={50} onChange={(v) => up({ letterSpacing: v })} />
          </div>
          <Color label="Colour" value={el.color} onChange={(v) => v && up({ color: v })} />
          <Label className="font-normal"><Checkbox checked={el.uppercase} onCheckedChange={(v) => up({ uppercase: v === true })} /> Uppercase</Label>
          <div className="grid gap-2 rounded-md border p-3">
            <Label className="font-normal">
              <Checkbox
                checked={!!el.boxes}
                onCheckedChange={(v) =>
                  up({ boxes: v === true ? { fill: "#2f4f4f", stroke: "#2f4f4f", strokeWidth: 2, shape: "square", padding: 0.15, gap: Math.round(el.fontSize * 0.1), radius: 0 } : undefined })
                }
              />
              Boxed letters
            </Label>
            {el.boxes && (
              <>
                <p className="text-xs text-muted-foreground">
                  Each character gets its own box. Spaces stay empty. Boxes never resize: shorter customer text keeps the box size and moves to follow the alignment.
                </p>
                <div className="grid gap-1">
                  <Label htmlFor="p-box-shape" className="text-xs text-muted-foreground">Box shape</Label>
                  <select id="p-box-shape" className={sel} value={el.boxes.shape ?? "square"} onChange={(e) => up({ boxes: { ...el.boxes!, shape: e.target.value as "square" | "tall" } })}>
                    <option value="square">Square (1 : 1)</option>
                    <option value="tall">Tall rectangle (1 wide : 1.5 high)</option>
                  </select>
                </div>
                {(() => {
                  // Reserve room for the longest text a customer may enter, so alignment has space to work in.
                  const linked = fields.find((f) => f.targets.some((t) => t.elementId === el.id && t.property === "text"));
                  const lines = el.text.split("\n");
                  const chars = linked?.maxLength ?? Math.max(...lines.map((l) => Array.from(l).length), 1);
                  const size = boxedSize(el, chars, lines.length);
                  return (
                    size && (
                      <Button type="button" size="sm" variant="secondary" onClick={() => up({ width: Math.round(size.width * 10) / 10, height: Math.round(size.height * 10) / 10 })}>
                        Fit width to {chars} characters{linked?.maxLength ? " (field max)" : ""}
                      </Button>
                    )
                  );
                })()}
                <Color label="Box background" value={el.boxes.fill} allowNone onChange={(v) => up({ boxes: { ...el.boxes!, fill: v } })} />
                <Color label="Box outline" value={el.boxes.stroke} allowNone onChange={(v) => up({ boxes: { ...el.boxes!, stroke: v } })} />
                <div className="grid grid-cols-2 gap-2">
                  {el.boxes.stroke && <Num label="Outline width" value={el.boxes.strokeWidth} min={0} max={50} step={0.5} onChange={(v) => up({ boxes: { ...el.boxes!, strokeWidth: v } })} />}
                  <Num label="Padding (× size)" value={el.boxes.padding} min={0} max={1} step={0.05} onChange={(v) => up({ boxes: { ...el.boxes!, padding: v } })} />
                  <Num label="Gap" value={el.boxes.gap} min={0} max={500} onChange={(v) => up({ boxes: { ...el.boxes!, gap: v } })} />
                  <Num label="Corner radius" value={el.boxes.radius} min={0} max={500} onChange={(v) => up({ boxes: { ...el.boxes!, radius: v } })} />
                </div>
              </>
            )}
          </div>
        </>
      )}

      {(el.type === "rect" || el.type === "ellipse" || el.type === "path") && (
        <>
          <Color label="Fill" value={el.fill} allowNone onChange={(v) => up({ fill: v })} />
          <Color label="Outline" value={el.stroke ?? null} allowNone onChange={(v) => up({ stroke: v ?? undefined, strokeWidth: v ? (el.strokeWidth ?? 2) : undefined })} />
          {el.stroke && <Num label="Outline width" value={el.strokeWidth ?? 1} min={0} max={100} step={0.5} onChange={(v) => up({ strokeWidth: v })} />}
          {el.type === "rect" && <Num label="Corner radius" value={el.radius ?? 0} min={0} max={500} onChange={(v) => up({ radius: v })} />}
          {el.type === "path" && (
            <div className="grid gap-1">
              <Label htmlFor="p-d" className="text-xs text-muted-foreground">Path data (advanced)</Label>
              <Textarea
                id="p-d"
                rows={3}
                className="font-mono text-xs"
                value={el.d}
                onChange={(e) => /^[MmLlHhVvCcSsQqTtAaZz0-9 .,\-eE]{1,20000}$/.test(e.target.value) && up({ d: e.target.value })}
              />
            </div>
          )}
        </>
      )}

      {el.type === "qr" && (
        <>
          <div className="grid gap-1">
            <Label htmlFor="p-qr" className="text-xs text-muted-foreground">Default content</Label>
            <Input id="p-qr" value={el.content} maxLength={900} onChange={(e) => up({ content: e.target.value })} />
          </div>
          <Color label="Foreground" value={el.foreground} onChange={(v) => v && up({ foreground: v })} />
          <Color label="Background" value={el.background} allowNone onChange={(v) => up({ background: v })} />
          <div className="grid gap-1">
            <Label htmlFor="p-ec" className="text-xs text-muted-foreground">Error correction</Label>
            <select id="p-ec" className={sel} value={el.errorCorrection} onChange={(e) => up({ errorCorrection: e.target.value as typeof el.errorCorrection })}>
              <option value="L">Low (7%)</option>
              <option value="M">Medium (15%)</option>
              <option value="Q">Quartile (25%)</option>
              <option value="H">High (30%)</option>
            </select>
          </div>
        </>
      )}

      {el.type === "calendar" && (
        <>
          <div className="grid gap-1">
            <Label htmlFor="p-date" className="text-xs text-muted-foreground">Date shown (month) and marked</Label>
            <Input id="p-date" type="date" value={el.date} onChange={(e) => up({ date: e.target.value })} className="h-9" />
            <p className="text-xs text-muted-foreground">Tick “Date” under Fields so customers pick their own date.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1">
              <Label htmlFor="p-marker" className="text-xs text-muted-foreground">Marker</Label>
              <select id="p-marker" className={sel} value={el.marker} onChange={(e) => up({ marker: e.target.value as typeof el.marker })}>
                <option value="heart">Heart</option>
                <option value="circle">Circle</option>
                <option value="square">Square</option>
                <option value="none">None</option>
              </select>
            </div>
            <div className="grid gap-1">
              <Label htmlFor="p-week" className="text-xs text-muted-foreground">Week starts on</Label>
              <select id="p-week" className={sel} value={el.weekStart} onChange={(e) => up({ weekStart: e.target.value as typeof el.weekStart })}>
                <option value="sunday">Sunday</option>
                <option value="monday">Monday</option>
              </select>
            </div>
          </div>
          <Color label="Marker colour" value={el.markerColor} onChange={(v) => v && up({ markerColor: v })} />
          <Label className="font-normal">
            <Checkbox checked={el.markerFilled} onCheckedChange={(v) => up({ markerFilled: v === true })} /> Filled marker
          </Label>
          {el.markerFilled && <Color label="Marked day number" value={el.markerTextColor} onChange={(v) => v && up({ markerTextColor: v })} />}
          <Color label="Day numbers" value={el.color} onChange={(v) => v && up({ color: v })} />
          <Color label="Month heading" value={el.titleColor} allowNone onChange={(v) => up({ titleColor: v })} />
          <Color label="Weekday names" value={el.weekdayColor} allowNone onChange={(v) => up({ weekdayColor: v })} />
          <Color label="Grid lines" value={el.gridColor} allowNone onChange={(v) => up({ gridColor: v })} />
          <div className="grid grid-cols-2 gap-2">
            <Num label="Grid width" value={el.gridWidth} min={0} max={20} step={0.5} onChange={(v) => up({ gridWidth: v })} />
            <div className="grid gap-1">
              <Label htmlFor="p-cfont" className="text-xs text-muted-foreground">Font</Label>
              <select id="p-cfont" className={sel} value={el.fontFamily} onChange={(e) => up({ fontFamily: e.target.value as typeof el.fontFamily })}>
                {FONT_FAMILIES.map((family) => <option key={family} value={family}>{FONT_LABELS[family]}</option>)}
              </select>
            </div>
          </div>
          <Label className="font-normal">
            <Checkbox checked={el.uppercase} onCheckedChange={(v) => up({ uppercase: v === true })} /> Capital letters for month and weekdays
          </Label>
        </>
      )}

      {el.type === "image" && (
        <>
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">Image</Label>
            {el.src && !el.src.startsWith("upload:") && (
              <div className="flex h-24 items-center justify-center rounded-md bg-surface p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- template artwork preview */}
                <img src={imageUrl(el.src)} alt="" className="max-h-full max-w-full object-contain" />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setPickerOpen(true)}>
                <ImagePlus /> {el.src ? "Replace image" : "Choose image"}
              </Button>
              {el.src && (
                <Button type="button" size="sm" variant="ghost" onClick={() => up({ src: "" })}>
                  Remove
                </Button>
              )}
            </div>
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground">Use a web address instead</summary>
              <Input
                id="p-src"
                aria-label="Image web address"
                className="mt-2 h-8"
                value={el.src.startsWith("upload:") ? "" : el.src}
                placeholder="https://…"
                onChange={(e) => up({ src: e.target.value })}
              />
            </details>
            <p className="text-xs text-muted-foreground">
              Fixed artwork appears on every customer&apos;s design. For a customer photo instead, leave it empty and make “Photo” editable.
            </p>
            <AssetPicker
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              onPick={(a) =>
                // Fit the frame to the image's proportions (keeping the current width).
                up({ src: a.url, height: Math.round(((el.width * a.height) / a.width) * 10) / 10, fit: "contain" })
              }
            />
          </div>
          <div className="grid gap-2 rounded-md border p-3">
              <FrameShapePicker store={store} el={el} />
              {el.clip?.shape === "rect" && <Num label="Corner radius" value={el.clip.radius} min={0} onChange={(v) => up({ clip: { shape: "rect", radius: v } })} />}
              <Color label="Frame outline" value={el.frameStroke ?? null} allowNone onChange={(v) => up(v ? { frameStroke: v, frameStrokeWidth: el.frameStrokeWidth || 4 } : { frameStroke: undefined, frameStrokeWidth: undefined })} />
              {el.frameStroke && <Num label="Outline width" value={el.frameStrokeWidth} min={0} max={200} onChange={(v) => up({ frameStrokeWidth: v })} />}
          </div>
          <div className="grid gap-1">
            <Label htmlFor="p-ph" className="text-xs text-muted-foreground">Placeholder text</Label>
            <Input id="p-ph" value={el.placeholder ?? ""} maxLength={40} onChange={(e) => up({ placeholder: e.target.value || undefined })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="p-fit" className="text-xs text-muted-foreground">Fit</Label>
            <select id="p-fit" className={sel} value={el.fit} onChange={(e) => up({ fit: e.target.value as typeof el.fit })}>
              <option value="cover">Fill the frame (crop)</option>
              <option value="contain">Fit inside the frame</option>
            </select>
          </div>
          {el.src && el.fit === "cover" && <div className="grid gap-3 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium">Crop image</p><Button type="button" size="sm" variant="ghost" onClick={() => up({ crop: undefined })}>Reset</Button></div>
            <label className="grid gap-1 text-xs text-muted-foreground">Zoom ({(el.crop?.zoom ?? 1).toFixed(1)}×)
              <input aria-label="Crop zoom" type="range" min={1} max={5} step={0.1} value={el.crop?.zoom ?? 1} onChange={(event) => up({ crop: { zoom: Number(event.target.value), x: el.crop?.x ?? 0, y: el.crop?.y ?? 0, rotate: el.crop?.rotate ?? 0, flipX: el.crop?.flipX ?? false, ...(el.crop?.aspect ? { aspect: el.crop.aspect } : {}) } })} />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">Horizontal position
              <input aria-label="Crop horizontal position" type="range" min={-1} max={1} step={0.01} value={el.crop?.x ?? 0} onChange={(event) => up({ crop: { zoom: el.crop?.zoom ?? 1, x: Number(event.target.value), y: el.crop?.y ?? 0, rotate: el.crop?.rotate ?? 0, flipX: el.crop?.flipX ?? false, ...(el.crop?.aspect ? { aspect: el.crop.aspect } : {}) } })} />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">Vertical position
              <input aria-label="Crop vertical position" type="range" min={-1} max={1} step={0.01} value={el.crop?.y ?? 0} onChange={(event) => up({ crop: { zoom: el.crop?.zoom ?? 1, x: el.crop?.x ?? 0, y: Number(event.target.value), rotate: el.crop?.rotate ?? 0, flipX: el.crop?.flipX ?? false, ...(el.crop?.aspect ? { aspect: el.crop.aspect } : {}) } })} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1 text-xs text-muted-foreground">Rotate
                <select aria-label="Crop rotation" className={sel} value={el.crop?.rotate ?? 0} onChange={(event) => up({ crop: { zoom: el.crop?.zoom ?? 1, x: el.crop?.x ?? 0, y: el.crop?.y ?? 0, rotate: Number(event.target.value) as 0 | 90 | 180 | 270, flipX: el.crop?.flipX ?? false, ...(el.crop?.aspect ? { aspect: el.crop.aspect } : {}) } })}><option value={0}>0°</option><option value={90}>90°</option><option value={180}>180°</option><option value={270}>270°</option></select>
              </label>
              <Label className="self-end"><Checkbox checked={el.crop?.flipX ?? false} onCheckedChange={(checked) => up({ crop: { zoom: el.crop?.zoom ?? 1, x: el.crop?.x ?? 0, y: el.crop?.y ?? 0, rotate: el.crop?.rotate ?? 0, flipX: checked === true, ...(el.crop?.aspect ? { aspect: el.crop.aspect } : {}) } })} /> Flip horizontal</Label>
            </div>
          </div>}
        </>
      )}

      <div className="grid grid-cols-2 gap-2 border-t pt-4">
        <Num label="X" value={el.x} onChange={(v) => up({ x: v })} />
        <Num label="Y" value={el.y} onChange={(v) => up({ y: v })} />
        <Num label="Width" value={el.width} min={1} onChange={(v) => up({ width: v })} />
        <Num label="Height" value={el.height} min={0} onChange={(v) => up({ height: v })} />
        <Num label="Rotation°" value={el.rotation ?? 0} min={-360} max={360} onChange={(v) => up({ rotation: v || undefined })} />
        <label className="grid gap-1 text-xs text-muted-foreground">Opacity <span className="flex items-center gap-2"><input aria-label="Layer opacity" className="min-w-0 flex-1 accent-primary" type="range" min={0} max={100} value={Math.round((el.opacity ?? 1) * 100)} onChange={(event) => { const value = Number(event.target.value); up({ opacity: value >= 100 ? undefined : value / 100 }); }} /><output className="w-10 text-right text-foreground">{Math.round((el.opacity ?? 1) * 100)}%</output></span></label>
        <label className="grid gap-1 text-xs text-muted-foreground">Blend mode <select aria-label="Layer blend mode" className={sel} value={el.blendMode ?? "normal"} onChange={(event) => up({ blendMode: event.target.value === "normal" ? undefined : event.target.value as typeof el.blendMode })}>{BLEND_MODES.map((mode) => <option key={mode} value={mode}>{mode.replaceAll("-", " ").replace(/\b\w/g, (char) => char.toUpperCase())}</option>)}</select></label>
      </div>
    </div>
  );
}
