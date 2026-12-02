"use client";

import { applyFields, defaultValues, type FieldValues, isFieldVisible, validateValues } from "@pryntkit/design-schema";
import { renderSvg } from "@pryntkit/renderer";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@pryntkit/ui/components/dialog";
import { useMemo, useState } from "react";
import { FieldInput } from "@/components/editor/field-input";
import type { Snapshot } from "./builder-store";

/** Shows the exact customer form and live preview for the current draft. */
export function CustomerPreview({ open, onOpenChange, snapshot }: { open: boolean; onOpenChange: (o: boolean) => void; snapshot: Snapshot }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[min(1100px,96vw)] max-w-none overflow-hidden sm:max-w-none">
        <DialogHeader>
          <DialogTitle>Customer preview</DialogTitle>
          <DialogDescription>This is the form customers will see. Changes here aren&apos;t saved.</DialogDescription>
        </DialogHeader>
        {open && <PreviewBody snapshot={snapshot} />}
      </DialogContent>
    </Dialog>
  );
}

function PreviewBody({ snapshot }: { snapshot: Snapshot }) {
  const [values, setValues] = useState<FieldValues>(() => defaultValues(snapshot.fields));
  const errors = useMemo(() => validateValues(snapshot.fields, values).errors, [snapshot.fields, values]);
  const svg = useMemo(
    () =>
      renderSvg(applyFields(snapshot.doc, snapshot.fields, values), {
        imageResolver: (src) => (src.startsWith("upload:") ? `/api/v1/uploads/${src.slice(7)}/content` : src),
      }),
    [snapshot, values],
  );

  return (
    <div className="grid min-h-0 gap-6 md:grid-cols-[320px_1fr]">
      <div className="grid max-h-[70vh] content-start gap-5 overflow-y-auto pr-2">
        {snapshot.fields.length === 0 && <p className="text-sm text-muted-foreground">No editable fields yet.</p>}
        {snapshot.fields
          .filter((f) => isFieldVisible(f, values))
          .map((f) => (
            <FieldInput key={f.key} field={f} value={values[f.key] ?? ""} error={errors[f.key]} document={snapshot.doc} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
          ))}
      </div>
      <div
        className="flex max-h-[70vh] items-center justify-center bg-surface p-6 [&>svg]:h-auto [&>svg]:max-h-[64vh] [&>svg]:w-auto [&>svg]:max-w-full [&>svg]:shadow-xl"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}
