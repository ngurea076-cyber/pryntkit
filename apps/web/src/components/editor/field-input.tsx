"use client";

import type { DesignDocument, TemplateField } from "@pryntkit/design-schema";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { cn } from "@pryntkit/ui/lib/utils";
import { Check } from "lucide-react";
import { AiWrite, type AiContext } from "@/components/ai/ai-write";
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
  const describedBy = error ? `${id}-error` : field.help ? `${id}-help` : undefined;
  const counter =
    field.maxLength && (field.type === "text" || field.type === "multiline") ? `${value.length}/${field.maxLength}` : null;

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
          id={id}
          value={value}
          rows={Math.min(field.maxLines ?? 3, 6)}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
      );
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
        <ImageField value={value} onChange={onChange} document={document} elementId={field.targets[0]!.elementId} invalid={!!error} target={uploadTarget} signInHref={signInHref} />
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
      {ai && (field.type === "text" || field.type === "multiline") && (
        <AiWrite
          context={{ ...ai, fieldLabel: field.label, currentValue: value, maxLength: field.maxLength, maxLines: field.type === "multiline" ? (field.maxLines ?? 3) : 1 }}
          onApply={onChange}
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
