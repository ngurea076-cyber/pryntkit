import { parseRichTextValue, serializeRichTextValue, type DesignDocument, type RichTextPayload, type TemplateField } from "@pryntkit/design-schema";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { cn } from "@pryntkit/ui/lib/utils";
import { Bold, Check, Italic } from "lucide-react";
import { AiWrite, type AiContext } from "@/components/ai/ai-write";
import { useRef, useState } from "react";
import { ImageField, type UploadTarget } from "./image-field";
import { QrField } from "./qr-field";

export function FieldInput({
  field,
  value,
  error,
  warning,
  onChange,
  document,
  uploadTarget,
  signInHref,
  locked,
  ai,
}: {
  /** AI writing context for text fields (omit to hide the "Write for me" button). */
  ai?: Omit<AiContext, "fieldLabel" | "maxLength" | "maxLines" | "currentValue">;
  document?: DesignDocument;
  uploadTarget?: UploadTarget;
  /** Guest editor: where image fields send people to sign in. */
  signInHref?: string;
  /** Set by an event organizer: shown, but not editable. */
  locked?: boolean;
  field: TemplateField;
  value: string;
  error?: string;
  warning?: string;
  onChange: (value: string) => void;
}) {
  const id = `field-${field.key}`;
  const rich = field.type === "richtext" ? parseRichTextValue(value) : null;
  const multilineRef = useRef<HTMLTextAreaElement>(null);
  const listMatch = field.type === "multiline" ? /^(\s*)([•*-]|\d+[.)])\s+/m.exec(field.default) : null;
  const listPrefix = listMatch ? `${listMatch[1]}${listMatch[2]} ` : null;
  const describedBy = error ? `${id}-error` : field.help ? `${id}-help` : undefined;
  const counter =
    field.maxLength && (field.type === "text" || field.type === "multiline" || field.type === "richtext") ? `${rich?.text.length ?? value.length}/${field.maxLength}` : null;

  let control: React.ReactNode;
  if (locked) {
    return (
      <div className="grid gap-2">
        <Label htmlFor={id}>{field.label}</Label>
        <Input id={id} value={value} readOnly aria-readonly className="bg-surface text-muted-foreground" aria-describedby={`${id}-locked`} />
        <p id={`${id}-locked`} className="text-xs text-muted-foreground">
          Filled in from your ticket.
        </p>
      </div>
    );
  }
  switch (field.type) {
    case "multiline":
      control = (
        <Textarea
          ref={multilineRef}
          id={id}
          value={value}
          rows={Math.min(field.maxLines ?? 3, 6)}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !listPrefix) return;
            const input = e.currentTarget;
            const start = input.selectionStart;
            const end = input.selectionEnd;
            const lineStart = input.value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
            const lineEndAt = input.value.indexOf("\n", start);
            const lineEnd = lineEndAt < 0 ? input.value.length : lineEndAt;
            const currentLine = input.value.slice(lineStart, lineEnd);
            const currentMarker = /^(\s*)([•*-]|\d+[.)])\s+/.exec(currentLine);
            if (!currentMarker) return;
            e.preventDefault();
            const content = currentLine.slice(currentMarker[0].length).trim();
            if (!content && start === end) {
              const next = `${input.value.slice(0, lineStart)}${input.value.slice(lineEnd)}`;
              onChange(next);
              requestAnimationFrame(() => input.setSelectionRange(lineStart, lineStart));
              return;
            }
            const nextPrefix = /^\d+[.)]$/.test(currentMarker[2])
              ? `${currentMarker[1]}${Number.parseInt(currentMarker[2], 10) + 1}. `
              : `${currentMarker[1]}${currentMarker[2]} `;
            const insertion = `\n${nextPrefix}`;
            const next = `${input.value.slice(0, start)}${insertion}${input.value.slice(end)}`;
            if (field.maxLength && next.length > field.maxLength) return;
            onChange(next);
            const caret = start + insertion.length;
            requestAnimationFrame(() => input.setSelectionRange(caret, caret));
          }}
          onChange={(e) => {
            const input = e.currentTarget;
            let next = input.value;
            const firstLine = next.split("\n", 1)[0] ?? "";
            if (listPrefix && field.defaultAsCanvasPlaceholder && next.trim() && !/^(\s*(?:[•*-]|\d+[.)])\s+)/.test(firstLine)) {
              next = `${listPrefix}${next}`;
              const caret = input.selectionStart + listPrefix.length;
              onChange(next);
              requestAnimationFrame(() => input.setSelectionRange(caret, caret));
              return;
            }
            onChange(next);
          }}
        />
      );
      break;
    case "richtext":
      control = <RichTextInput id={id} value={value} maxLength={field.maxLength} onChange={onChange} describedBy={describedBy} invalid={!!error} />;
      break;
    case "date":
      control = (
        <Input id={id} type="date" value={value} aria-invalid={!!error} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />
      );
      break;
    case "select":
      control = (
        <select
          id={id}
          value={value}
          aria-invalid={!!error}
          className="h-10 rounded-md bg-secondary px-3 text-sm"
          onChange={(e) => onChange(e.target.value)}
        >
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
      break;
    case "checkbox":
      return (
        <Label className="font-normal">
          <Checkbox checked={value === "true"} onCheckedChange={(v) => onChange(v === true ? "true" : "false")} />
          {field.label}
        </Label>
      );
    case "color":
      control = field.allowedColors?.length ? (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={field.label}>
          {field.allowedColors.map((c) => {
            const active = c.toLowerCase() === value.toLowerCase();
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={c}
                onClick={() => onChange(c)}
                className={cn(
                  "flex size-8 items-center justify-center rounded-full ring-offset-2 transition-shadow",
                  active ? "ring-2 ring-ink" : "ring-1 ring-black/10 hover:ring-black/30",
                )}
                style={{ backgroundColor: c }}
              >
                {active && <Check className="size-4 text-white mix-blend-difference" aria-hidden />}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <input type="color" aria-label={field.label} value={value} onChange={(e) => onChange(e.target.value)} className="size-10 rounded-md" />
          <Input id={id} value={value} maxLength={7} onChange={(e) => onChange(e.target.value)} className="w-28 font-mono" />
        </div>
      );
      break;
    case "qr":
      control = <QrField value={value} allowed={field.qrTypes} onChange={onChange} invalid={!!error} />;
      break;
    case "image":
      control = document ? (
        <ImageField value={value} onChange={onChange} document={document} elementId={field.targets[0]!.elementId} invalid={!!error} target={uploadTarget} />
      ) : null;
      break;
    default:
      control = (
        <Input
          id={id}
          value={value}
          maxLength={field.maxLength ? field.maxLength + 20 : undefined}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>
          {field.label}
          {field.required && <span className="text-muted-foreground">*</span>}
        </Label>
        {counter && (
          <span className={cn("text-xs tabular-nums", field.maxLength && value.length > field.maxLength ? "text-destructive" : "text-muted-foreground")}>
            {counter}
          </span>
        )}
      </div>
      {control}
      {field.type === "multiline" && listPrefix && <p className="text-xs text-muted-foreground">Press Enter to continue the list.</p>}
      {ai && (field.type === "text" || field.type === "multiline" || field.type === "richtext") && (
        <AiWrite
          context={{ ...ai, fieldLabel: field.label, currentValue: rich?.text ?? value, maxLength: field.maxLength, maxLines: field.type === "multiline" || field.type === "richtext" ? (field.maxLines ?? 3) : 1 }}
          onApply={(text) => onChange(field.type === "richtext" ? serializeRichTextValue({ text, spans: [] }) : text)}
          signInHref={signInHref}
        />
      )}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : warning ? (
        <p className="text-xs text-warning">{warning}</p>
      ) : field.help ? (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {field.help}
        </p>
      ) : null}
    </div>
  );
}

function RichTextInput({ id, value, maxLength, onChange, describedBy, invalid }: {
  id: string; value: string; maxLength?: number; onChange: (value: string) => void; describedBy?: string; invalid: boolean;
}) {
  const rich = parseRichTextValue(value);
  const [selection, setSelection] = useState<[number, number]>([0, 0]);
  const update = (next: RichTextPayload) => onChange(serializeRichTextValue(next));
  const format = (patch: Partial<NonNullable<RichTextPayload["spans"][number]>>) => {
    const [start, end] = selection;
    if (start >= end) return;
    const styles: Array<Record<string, string | number | boolean>> = Array.from({ length: rich.text.length }, () => ({}));
    for (const span of rich.spans) for (let i = span.start; i < Math.min(span.end, rich.text.length); i++) styles[i] = { ...styles[i], ...(span.color ? { color: span.color } : {}), ...(span.fontSize ? { fontSize: span.fontSize } : {}), ...(span.fontWeight ? { fontWeight: span.fontWeight } : {}), ...(span.italic !== undefined ? { italic: span.italic } : {}) };
    for (let i = start; i < Math.min(end, rich.text.length); i++) styles[i] = { ...styles[i], ...patch };
    const spans: RichTextPayload["spans"] = [];
    for (let i = 0; i < styles.length;) {
      const current = styles[i]!;
      let endAt = i + 1;
      while (endAt < styles.length && JSON.stringify(styles[endAt]) === JSON.stringify(current)) endAt++;
      if (Object.keys(current).length) spans.push({ start: i, end: endAt, ...current } as RichTextPayload["spans"][number]);
      i = endAt;
    }
    update({ ...rich, spans });
  };
  const toggle = (key: "fontWeight" | "italic") => {
    const [start, end] = selection;
    const active = start < end && Array.from({ length: end - start }, (_, index) => {
      const span = rich.spans.find((item) => item.start <= start + index && item.end > start + index);
      return key === "italic" ? !!span?.italic : (span?.fontWeight ?? 400) >= 700;
    }).every(Boolean);
    format({ [key]: key === "italic" ? !active : active ? 400 : 700 } as Partial<NonNullable<RichTextPayload["spans"][number]>>);
  };
  const updateText = (text: string) => {
    const [start, end] = selection;
    const delta = text.length - (rich.text.length - (end - start));
    const spans = rich.spans.map((span) => {
      if (span.end <= start) return span;
      if (span.start >= end) return { ...span, start: Math.max(start, span.start + delta), end: Math.max(start, span.end + delta) };
      return { ...span, end: Math.max(span.start + 1, span.end + delta) };
    }).filter((span) => span.end > span.start && span.start < text.length);
    update({ text, spans });
  };
  return <div className="grid gap-2">
    <div className="flex items-center gap-1 rounded-md border bg-surface p-1" role="toolbar" aria-label="Text formatting">
      <button type="button" aria-label="Bold selected text" title="Bold" disabled={selection[0] >= selection[1]} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle("fontWeight")} className="grid size-8 place-items-center rounded hover:bg-background disabled:opacity-40"><Bold className="size-4" /></button>
      <button type="button" aria-label="Italic selected text" title="Italic" disabled={selection[0] >= selection[1]} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle("italic")} className="grid size-8 place-items-center rounded hover:bg-background disabled:opacity-40"><Italic className="size-4" /></button>
      <label className="ml-1 flex items-center gap-1 text-xs text-muted-foreground">Text colour<input type="color" aria-label="Selected text colour" disabled={selection[0] >= selection[1]} onChange={(e) => format({ color: e.target.value })} className="size-7 rounded border bg-background disabled:opacity-40" /></label>
      <span className="ml-auto text-[11px] text-muted-foreground">Select text, then format</span>
    </div>
    <Textarea id={id} value={rich.text} maxLength={maxLength} rows={4} aria-invalid={invalid} aria-describedby={describedBy} onSelect={(e) => setSelection([e.currentTarget.selectionStart, e.currentTarget.selectionEnd])} onChange={(e) => updateText(e.target.value)} />
    {rich.spans.length > 0 && <div aria-label="Formatted text preview" className="rounded-md border bg-background p-2 text-sm whitespace-pre-wrap">{Array.from(rich.text).map((char, index) => {
      const span = rich.spans.find((item) => item.start <= index && item.end > index);
      return <span key={index} style={{ color: span?.color, fontSize: span?.fontSize, fontWeight: span?.fontWeight, fontStyle: span?.italic ? "italic" : undefined }}>{char}</span>;
    })}</div>}
  </div>;
}
