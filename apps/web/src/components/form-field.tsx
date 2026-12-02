import { Input } from "@pryntkit/ui/components/input";
import { cn } from "@pryntkit/ui/lib/utils";
import { Label } from "@pryntkit/ui/components/primitives";
import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps } from "react";
import type { FieldError } from "react-hook-form";

interface FormFieldProps extends ComponentProps<typeof Input> {
  label: string;
  error?: FieldError;
  hint?: string;
}

export function FormField({ label, error, hint, type, className, ...inputProps }: FormFieldProps) {
  const id = useId();
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className={isPassword ? "relative" : undefined}>
        <Input
          id={id}
          type={isPassword && showPassword ? "text" : type}
          className={cn(className, isPassword && "pr-11")}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          {...inputProps}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((visible) => !visible)}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        )}
      </div>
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
