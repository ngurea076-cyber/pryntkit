import { EDITABLE_PROPERTIES, SEMICOLON_NEW_LINE_HELP, type DesignElement, type FieldType, type TemplateField } from "@pryntkit/design-schema";
import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useStore } from "zustand";
import { type BuilderStore, uniqueFieldKey } from "./builder-store";
import { colorProp, linkedColorTargets } from "./color-links";

type Property = TemplateField["targets"][number]["property"];

const PROPERTY_LABEL: Record<Property, string> = {
  text: "Text",
  color: "Text colour",
  fill: "Fill colour",
  stroke: "Outline colour",
  content: "QR code content",
  foreground: "QR colour",
  src: "Photo",
  visible: "Show / hide",
  date: "Date (customer picks it)",
  markerColor: "Marker colour",
};

/** Field type a property maps to by default. */
function fieldTypeFor(el: DesignElement, property: Property): FieldType {
  if (property === "visible") return "checkbox";
  if (property === "content") return "qr";
  if (property === "src") return "image";
  if (property === "date") return "date";
  if (property === "text") return el.type === "text" && (el.text.includes("\n") || el.semicolonNewLines) ? "multiline" : "text";
  return "color";
}

function currentValue(el: DesignElement, property: Property): string {
  if (property === "visible") return el.visible === false ? "false" : "true";
  if (property === "src") return "";
  const v = (el as unknown as Record<string, unknown>)[property];
  return typeof v === "string" ? v : "";
}

const compatible = (a: FieldType, b: FieldType) => a === b || ((a === "text" || a === "multiline") && (b === "text" || b === "multiline"));

export function FieldsPanel({ store }: { store: BuilderStore }) {
  const doc = useStore(store, (s) => s.doc);
  const fields = useStore(store, (s) => s.fields);
  const page = useStore(store, (s) => s.page);
  const selectedId = useStore(store, (s) => s.selectedId);
  const el = doc.pages[page]?.elements.find((e) => e.id === selectedId);
  const apply = store.getState().apply;

  const fieldFor = (elementId: string, property: Property) =>
    fields.find((f) => f.targets.some((t) => t.elementId === elementId && t.property === property));

  const enable = (el: DesignElement, property: Property, linkTo?: string) =>
    apply((s) => {
      if (linkTo) {
        const field = s.fields.find((f) => f.key === linkTo);
        field?.targets.push({ elementId: el.id, property });
        if (property === "text" && el.type === "text" && el.semicolonNewLines && field && !field.help?.includes(SEMICOLON_NEW_LINE_HELP)) {
          field.help = field.help ? `${field.help} ${SEMICOLON_NEW_LINE_HELP}` : SEMICOLON_NEW_LINE_HELP;
        }
        return s;
      }
      const type = fieldTypeFor(el, property);
      // A colour field on a linked element recolours every element in the link.
      const linked = el.colorLink && property === colorProp(el) ? linkedColorTargets(s.doc, el.colorLink) : [];
      const base = property === "text" ? el.id : `${el.id}_${property}`;
      const value = currentValue(el, property);
      s.fields.push({
        key: uniqueFieldKey(s.fields, base),
        label: property === "text" ? "Text" : property === "date" ? "Date" : PROPERTY_LABEL[property],
        type,
        targets: linked.length > 1 ? linked : [{ elementId: el.id, property }],
        default: type === "date" ? (property === "date" ? value : "") : value,
        ...(type === "date" ? { dateFormat: "long" as const } : {}),
        required: false,
        step: 1,
        ...(type === "text" || type === "multiline" ? { maxLength: Math.max(20, Math.ceil(value.length * 1.5)) } : {}),
        ...(type === "multiline" ? { maxLines: Math.max(2, value.split(/[;\n]/).length) } : {}),
        ...(property === "text" && el.type === "text" && el.semicolonNewLines ? { help: SEMICOLON_NEW_LINE_HELP } : {}),
        ...(type === "color" && value ? { allowedColors: [value, "#171a20", "#0f766e", "#1d4ed8", "#be185d", "#c2410c", "#166534"].filter((c, i, a) => a.indexOf(c) === i) } : {}),
      });
      return s;
    });

  const disable = (el: DesignElement, property: Property) =>
    apply((s) => {
      for (const f of s.fields) f.targets = f.targets.filter((t) => !(t.elementId === el.id && t.property === property));
      s.fields = s.fields.filter((f) => f.targets.length > 0);
      return s;
    });

  const patchField = (key: string, patch: Partial<TemplateField>) =>
    apply((s) => {
      const i = s.fields.findIndex((f) => f.key === key);
      if (i >= 0) s.fields[i] = { ...s.fields[i]!, ...patch } as TemplateField;
      return s;
    }, `field:${key}:${Object.keys(patch).join(",")}`);

  const move = (key: string, dir: -1 | 1) =>
    apply((s) => {
      const i = s.fields.findIndex((f) => f.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.fields.length) return s;
      [s.fields[i], s.fields[j]] = [s.fields[j]!, s.fields[i]!];
      return s;
    });

  return (
    <div className="grid gap-5">
      {el ? (
        <div className="grid gap-3">
          <p className="text-sm font-medium">What customers can change on <span className="font-mono text-xs">{el.id}</span></p>
          {(EDITABLE_PROPERTIES[el.type] as readonly Property[]).map((property) => {
            const field = fieldFor(el.id, property);
            const type = fieldTypeFor(el, property);
            const linkable = fields.filter((f) => !field && compatible(f.type, type));
            return (
              <div key={property} className="grid gap-2 rounded-md bg-surface p-3">
                <Label className="font-normal">
                  <Checkbox checked={!!field} onCheckedChange={(v) => (v === true ? enable(el, property) : disable(el, property))} />
                  {PROPERTY_LABEL[property]}
                  {field && <span className="text-xs text-muted-foreground">→ field “{field.label}”</span>}
                </Label>
                {!field && linkable.length > 0 && (
                  <select
                    aria-label={`Link ${PROPERTY_LABEL[property]} to an existing field`}
                    className="h-8 rounded bg-background px-2 text-xs"
                    value=""
                    onChange={(e) => e.target.value && enable(el, property, e.target.value)}
                  >
                    <option value="">…or link to an existing field</option>
                    {linkable.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                  </select>
                )}
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">Everything not ticked stays locked for customers.</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Select an element to choose what customers can change.</p>
      )}

      <div className="grid gap-3 border-t pt-4">
        <p className="text-sm font-medium">Customer form ({fields.length} fields, in this order)</p>
        {fields.length === 0 && <p className="text-xs text-muted-foreground">No editable fields yet — customers couldn&apos;t change anything.</p>}
        {fields.map((f, i) => (
          <details key={f.key} className="rounded-md border p-3" open={!!el && f.targets.some((t) => t.elementId === el.id)}>
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm">
              <span>{f.label} <span className="text-xs text-muted-foreground">({f.type}, {f.targets.length} target{f.targets.length > 1 ? "s" : ""})</span></span>
              <span className="flex gap-1" onClick={(e) => e.preventDefault()}>
                <Button size="icon" variant="ghost" className="size-7" aria-label="Move up" disabled={i === 0} onClick={() => move(f.key, -1)}><ArrowUp /></Button>
                <Button size="icon" variant="ghost" className="size-7" aria-label="Move down" disabled={i === fields.length - 1} onClick={() => move(f.key, 1)}><ArrowDown /></Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-7"
                  aria-label={`Remove field ${f.label}`}
                  onClick={() => apply((s) => ({ ...s, fields: s.fields.filter((x) => x.key !== f.key) }))}
                >
                  <Trash2 />
                </Button>
              </span>
            </summary>
            <div className="mt-3 grid gap-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1">
                  <Label className="text-xs text-muted-foreground" htmlFor={`fl-${f.key}`}>Label</Label>
                  <Input id={`fl-${f.key}`} className="h-8" value={f.label} maxLength={60} onChange={(e) => patchField(f.key, { label: e.target.value || " " })} />
                </div>
                {(f.type === "text" || f.type === "multiline" || f.type === "date") && (
                  <div className="grid gap-1">
                    <Label className="text-xs text-muted-foreground" htmlFor={`ft-${f.key}`}>Input type</Label>
                    <select
                      id={`ft-${f.key}`}
                      className="h-8 rounded bg-secondary px-2 text-sm"
                      value={f.type}
                      onChange={(e) => {
                        const type = e.target.value as FieldType;
                        patchField(f.key, type === "date" ? { type, default: "2026-12-12", dateFormat: "long", maxLength: undefined, maxLines: undefined } : { type, dateFormat: undefined });
                      }}
                    >
                      <option value="text">Single line</option>
                      <option value="multiline">Several lines</option>
                      <option value="date">Date picker</option>
                    </select>
                  </div>
                )}
              </div>
              <div className="grid gap-1">
                <Label className="text-xs text-muted-foreground" htmlFor={`fh-${f.key}`}>Help text (optional)</Label>
                <Input id={`fh-${f.key}`} className="h-8" value={f.help ?? ""} maxLength={200} onChange={(e) => patchField(f.key, { help: e.target.value || undefined })} />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs text-muted-foreground" htmlFor={`fs-${f.key}`}>Customer form step</Label>
                <select id={`fs-${f.key}`} className="h-8 rounded bg-secondary px-2 text-sm" value={f.step ?? 1} onChange={(e) => patchField(f.key, { step: Number(e.target.value) })}>
                  {Array.from({ length: 10 }, (_, index) => index + 1).map((step) => <option key={step} value={step}>Step {step}</option>)}
                </select>
              </div>
              {(f.type === "text" || f.type === "multiline") && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1">
                    <Label className="text-xs text-muted-foreground" htmlFor={`fm-${f.key}`}>Max characters</Label>
                    <Input id={`fm-${f.key}`} className="h-8" type="number" min={1} max={2000} value={f.maxLength ?? ""} onChange={(e) => patchField(f.key, { maxLength: e.target.value ? Number(e.target.value) : undefined })} />
                  </div>
                  {f.type === "multiline" && (
                    <div className="grid gap-1">
                      <Label className="text-xs text-muted-foreground" htmlFor={`fn-${f.key}`}>Max lines</Label>
                      <Input id={`fn-${f.key}`} className="h-8" type="number" min={1} max={40} value={f.maxLines ?? ""} onChange={(e) => patchField(f.key, { maxLines: e.target.value ? Number(e.target.value) : undefined })} />
                    </div>
                  )}
                </div>
              )}
              {f.type === "color" && (
                <div className="grid gap-1">
                  <Label className="text-xs text-muted-foreground" htmlFor={`fc-${f.key}`}>Allowed colours (comma separated, empty = any)</Label>
                  <Input
                    id={`fc-${f.key}`}
                    className="h-8 font-mono text-xs"
                    defaultValue={(f.allowedColors ?? []).join(", ")}
                    onBlur={(e) => {
                      const list = e.target.value.split(",").map((c) => c.trim()).filter((c) => /^#[0-9a-fA-F]{6}$/.test(c));
                      patchField(f.key, { allowedColors: list.length ? [...new Set([f.default, ...list])] : undefined });
                    }}
                  />
                </div>
              )}
              {f.type !== "checkbox" && f.type !== "image" && (
                <Label className="font-normal">
                  <Checkbox checked={f.required} onCheckedChange={(v) => patchField(f.key, { required: v === true })} /> Required
                </Label>
              )}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
