import { EDITABLE_PROPERTIES, MARKED_TEXT_HELP, SEMICOLON_NEW_LINE_HELP, type DesignElement, type FieldType, type TemplateField } from "@pryntkit/design-schema";
import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { ArrowDown, ArrowUp, Check, Trash2 } from "lucide-react";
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

const isTextField = (type: FieldType) => type === "text" || type === "multiline" || type === "richtext";
const compatible = (a: FieldType, b: FieldType) => a === b || (isTextField(a) && isTextField(b));
const hasMarkedText = (text: string) => /\*(?=\S)[^*\n]*\S\*/.test(text);
const textFieldHelp = (el: DesignElement, property: Property) => property === "text" && el.type === "text"
  ? [el.semicolonNewLines ? SEMICOLON_NEW_LINE_HELP : null, hasMarkedText(el.text) ? MARKED_TEXT_HELP : null].filter(Boolean).join(" ") || undefined
  : undefined;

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
        const help = textFieldHelp(el, property);
        if (field && help && !field.help?.includes(help)) {
          field.help = field.help ? `${field.help} ${help}` : help;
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
        ...(textFieldHelp(el, property) ? { help: textFieldHelp(el, property) } : {}),
        ...(type === "color" && value ? { allowedColors: [value, "#171a20", "#0f766e", "#1d4ed8", "#be185d", "#c2410c", "#166534"].filter((c, i, a) => a.indexOf(c) === i) } : {}),
      });
      return s;
    });

  const linkMatchingText = (selected: DesignElement) => {
    if (selected.type !== "text") return;
    apply((s) => {
      const matches = s.doc.pages.flatMap((p) => p.elements)
        .filter((item): item is Extract<DesignElement, { type: "text" }> => item.type === "text" && item.text.trim() === selected.text.trim())
        .slice(0, 20);
      const owned = (elementId: string) => s.fields.find((field) => field.targets.some((target) => target.elementId === elementId && target.property === "text"));
      const current = owned(selected.id);
      const additions = matches.filter((item) => !current?.targets.some((target) => target.elementId === item.id && target.property === "text") && (!owned(item.id) || owned(item.id)?.key === current?.key));
      if (current) {
        current.targets.push(...additions.map((item) => ({ elementId: item.id, property: "text" as const })));
      } else {
        const value = selected.text;
        const type: FieldType = value.includes("\n") || selected.semicolonNewLines ? "multiline" : "text";
        s.fields.push({
          key: uniqueFieldKey(s.fields, selected.id), label: "Text", type,
          targets: [selected, ...additions].map((item) => ({ elementId: item.id, property: "text" as const })),
          default: value, required: false, step: 1, maxLength: Math.max(20, Math.ceil(value.length * 1.5)),
          ...(type === "multiline" ? { maxLines: Math.max(2, value.split(/[;\n]/).length) } : {}),
          ...(textFieldHelp(selected, "text") ? { help: textFieldHelp(selected, "text") } : {}),
        });
      }
      return s;
    });
  };

  const identicalTextPages = el?.type === "text"
    ? new Set(doc.pages.flatMap((p, pageIndex) => el.text.trim() && p.elements.some((item) => item.type === "text" && item.text.trim() === el.text.trim()) ? [pageIndex + 1] : [])).size
    : 0;
  const matchingTextIds = el?.type === "text"
    ? doc.pages.flatMap((p) => p.elements).filter((item) => item.type === "text" && item.text.trim() === el.text.trim()).map((item) => item.id)
    : [];
  const matchingTextField = el?.type === "text" ? fieldFor(el.id, "text") : undefined;
  const matchingTextLinked = !!matchingTextField && matchingTextIds.length > 1 && matchingTextIds.every((id) => matchingTextField.targets.some((target) => target.elementId === id && target.property === "text"));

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

  const setGroup = (key: string, group: string) => apply((s) => {
    const field = s.fields.find((item) => item.key === key);
    if (!field) return s;
    const name = group.trim().slice(0, 40) || undefined;
    const existing = name ? s.fields.find((item) => item.group === name) : undefined;
    field.group = name;
    if (name) {
      field.layoutColumns = existing?.layoutColumns ?? 1;
      field.layoutGap = existing?.layoutGap ?? 12;
      field.allowLayoutChoice = existing?.allowLayoutChoice ?? true;
    } else {
      field.layoutColumns = undefined;
      field.layoutGap = undefined;
      field.allowLayoutChoice = undefined;
    }
    return s;
  });

  const patchGroupLayout = (group: string, patch: Partial<TemplateField>) => apply((s) => {
    s.fields = s.fields.map((field) => field.group === group ? { ...field, ...patch } : field);
    return s;
  });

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
          {el.type === "text" && identicalTextPages > 1 && <div className="grid gap-1">
            <Button type="button" variant={matchingTextLinked ? "default" : "secondary"} aria-pressed={matchingTextLinked} className="justify-start text-xs" onClick={() => linkMatchingText(el)}>
              {matchingTextLinked && <Check aria-hidden className="size-3.5" />}
              {matchingTextLinked ? `Linked across ${identicalTextPages} pages` : `Link matching text on ${identicalTextPages} pages`}
            </Button>
            <p className="text-xs text-muted-foreground">This connects text layers with the same wording across pages. When customers edit the field, every linked page updates.</p>
          </div>}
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
              <span>{f.label} <span className="text-xs text-muted-foreground">({f.type}, page{new Set(f.targets.map((target) => doc.pages.findIndex((p) => p.elements.some((item) => item.id === target.elementId)) + 1)).size > 1 ? "s" : ""} {Array.from(new Set(f.targets.map((target) => doc.pages.findIndex((p) => p.elements.some((item) => item.id === target.elementId)) + 1))).sort((a, b) => a - b).join(", ")})</span></span>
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
                {(isTextField(f.type) || f.type === "date") && (
                  <div className="grid gap-1">
                    <Label className="text-xs text-muted-foreground" htmlFor={`ft-${f.key}`}>Input type</Label>
                    <select
                      id={`ft-${f.key}`}
                      className="h-8 rounded bg-secondary px-2 text-sm"
                      value={f.type}
                      onChange={(e) => {
                        const type = e.target.value as FieldType;
                        patchField(f.key, type === "date" ? { type, default: "2026-12-12", dateFormat: "long", maxLength: undefined, maxLines: undefined } : { type, dateFormat: undefined, ...(type === "richtext" ? { maxLines: f.maxLines ?? 3 } : {}) });
                      }}
                    >
                      <option value="text">Single line</option>
                      <option value="multiline">Several lines</option>
                      <option value="richtext">Rich text</option>
                      <option value="date">Date picker</option>
                    </select>
                  </div>
                )}
              </div>
              <div className="grid gap-1">
                <Label className="text-xs text-muted-foreground" htmlFor={`fh-${f.key}`}>Help text (optional)</Label>
                <Input id={`fh-${f.key}`} className="h-8" value={f.help ?? ""} maxLength={200} onChange={(e) => patchField(f.key, { help: e.target.value || undefined })} />
              </div>
              {isTextField(f.type) && (
                <div className="grid gap-1 rounded-md bg-surface p-3">
                  <Label className="font-normal">
                    <Checkbox checked={f.aiEnabled ?? false} onCheckedChange={(checked) => patchField(f.key, { aiEnabled: checked === true })} />
                    Allow AI writing suggestions for this field
                  </Label>
                  <p className="pl-6 text-xs text-muted-foreground">Customers can request short copy suggestions that fit this field. AI stays off on every other field.</p>
                </div>
              )}
              {isTextField(f.type) && f.targets.some((target) => target.property === "text") && (
                <div className="grid gap-1 rounded-md bg-surface p-3">
                  <Label className="font-normal">
                    <Checkbox checked={f.defaultAsCanvasPlaceholder ?? false} onCheckedChange={(checked) => patchField(f.key, { defaultAsCanvasPlaceholder: checked === true })} />
                    Keep the original text on the design as a placeholder
                  </Label>
                  <p className="pl-6 text-xs text-muted-foreground">The customer text field starts empty. The text on the design stays until they enter a replacement. Add optional help text above to guide them.</p>
                </div>
              )}
              <div className="grid gap-2 rounded-md bg-surface p-3">
                <div className="grid gap-1">
                  <Label className="text-xs text-muted-foreground" htmlFor={`fg-${f.key}`}>Flex section (optional)</Label>
                  <Input id={`fg-${f.key}`} className="h-8" value={f.group ?? ""} maxLength={40} placeholder="e.g. Contact details" onChange={(e) => setGroup(f.key, e.target.value)} />
                  <span className="text-xs text-muted-foreground">Fields with the same section name appear together in the customer form.</span>
                </div>
                {f.group && <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="grid gap-1 text-xs text-muted-foreground">Columns
                      <select className="h-8 rounded bg-secondary px-2 text-sm text-foreground" value={f.layoutColumns ?? 1} onChange={(e) => patchGroupLayout(f.group!, { layoutColumns: Number(e.target.value) as 1 | 2 | 3 })}>
                        <option value={1}>1 column</option><option value={2}>2 columns</option><option value={3}>3 columns</option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-xs text-muted-foreground">Field spacing ({f.layoutGap ?? 12}px)
                      <input aria-label="Field spacing" type="range" min={0} max={48} step={4} value={f.layoutGap ?? 12} onChange={(e) => patchGroupLayout(f.group!, { layoutGap: Number(e.target.value) })} />
                    </label>
                  </div>
                  <Label className="font-normal"><Checkbox checked={f.allowLayoutChoice ?? true} onCheckedChange={(checked) => patchGroupLayout(f.group!, { allowLayoutChoice: checked === true })} /> Let customers adjust columns and spacing</Label>
                </>}
              </div>
              <div className="grid gap-1">
                <Label className="text-xs text-muted-foreground" htmlFor={`fs-${f.key}`}>Customer form step</Label>
                <select id={`fs-${f.key}`} className="h-8 rounded bg-secondary px-2 text-sm" value={f.step ?? 1} onChange={(e) => patchField(f.key, { step: Number(e.target.value) })}>
                  {Array.from({ length: 10 }, (_, index) => index + 1).map((step) => <option key={step} value={step}>Step {step}</option>)}
                </select>
              </div>
              {isTextField(f.type) && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1">
                    <Label className="text-xs text-muted-foreground" htmlFor={`fm-${f.key}`}>Max characters</Label>
                    <Input id={`fm-${f.key}`} className="h-8" type="number" min={1} max={2000} value={f.maxLength ?? ""} onChange={(e) => patchField(f.key, { maxLength: e.target.value ? Number(e.target.value) : undefined })} />
                  </div>
                  {(f.type === "multiline" || f.type === "richtext") && (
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
