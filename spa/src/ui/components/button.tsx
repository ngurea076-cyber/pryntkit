import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { Slot } from "radix-ui";
import type * as React from "react";
import { cn } from "../lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-all duration-200 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Royal blue pill — the main action. */
        default: "bg-primary text-primary-foreground shadow-[0_6px_16px_-6px_rgb(4_171_239/0.6)] hover:bg-primary-hover",
        /** Soft blue — the companion action. */
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        /** Lighter blue for a highlighted action on a primary surface. */
        accent: "bg-accent text-accent-foreground hover:bg-accent/90",
        /** White pill on blue/brand panels (e.g. the hero call to action). */
        white: "bg-white text-primary-text shadow-[0_8px_24px_-8px_rgb(11_27_63/0.35)] hover:bg-white/90",
        /** Translucent variants for use over imagery. */
        "on-image-dark": "bg-ink/80 text-ink-foreground backdrop-blur-sm hover:bg-ink/90",
        "on-image-light": "bg-white/75 text-ink backdrop-blur-sm hover:bg-white/90",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border border-primary/40 bg-transparent text-primary-text hover:border-primary hover:bg-secondary",
        ghost: "hover:bg-secondary",
        link: "px-0 text-primary-text underline underline-offset-4 decoration-1 hover:decoration-2",
      },
      size: {
        default: "h-11 px-6",
        sm: "h-9 px-4 text-xs",
        lg: "h-12 min-w-56 px-8 text-[15px]",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({ className, variant, size, asChild = false, loading, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={asChild ? undefined : disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Loader2 className="animate-spin" aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}
