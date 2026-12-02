import { Input } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { useId, type ComponentProps } from "react";
import type { FieldError } from "react-hook-form";

interface FormFieldProps extends ComponentProps<typeof Input> {
  label: string;
  error?: FieldError;
  hint?: string;
}

export function FormField({ label, error, hint, ...inputProps }: FormFieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={!!error} aria-describedby={describedBy} {...inputProps} />
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error.message}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
