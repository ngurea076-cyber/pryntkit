import { CheckCircle2, Eye, EyeOff, type LucideIcon } from "lucide-react";
import { forwardRef, useId, useState, type InputHTMLAttributes } from "react";
import type { FieldError } from "react-hook-form";
import { cn } from "@pryntkit/ui/lib/utils";

interface LineFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon: LucideIcon;
  error?: FieldError;
  /** Show the green tick (field filled in and passing validation). */
  valid?: boolean;
}

/**
 * Underlined auth input: leading icon, floating-free placeholder label, a tick when valid,
 * and a show/hide toggle for passwords. The label stays available to screen readers.
 */
export const LineField = forwardRef<HTMLInputElement, LineFieldProps>(function LineField(
  { label, icon: Icon, error, valid, type = "text", className, ...props },
  ref,
) {
  const id = useId();
  const [reveal, setReveal] = useState(false);
  const isPassword = type === "password";

  return (
    <div className={cn("grid gap-1.5", className)}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <div
        className={cn(
          "group relative flex items-center gap-3 border-b-2 pb-2.5 transition-colors",
          error ? "border-destructive/60" : "border-border focus-within:border-primary",
        )}
      >
        <Icon className={cn("size-5 shrink-0", error ? "text-destructive" : "text-muted-foreground group-focus-within:text-primary-text")} aria-hidden />
        <input
          ref={ref}
          id={id}
          type={isPassword && reveal ? "text" : type}
          placeholder={label}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-w-0 flex-1 bg-transparent py-1 text-[15px] font-medium text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/70"
          {...props}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setReveal((r) => !r)}
            className="rounded-md p-1 text-muted-foreground hover:text-foreground"
            aria-label={reveal ? "Hide password" : "Show password"}
          >
            {reveal ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
          </button>
        ) : (
          valid && <CheckCircle2 className="size-5 text-success" aria-label="Looks good" />
        )}
      </div>
      {error && <p id={`${id}-error`} className="text-xs text-destructive">{error.message}</p>}
    </div>
  );
});
