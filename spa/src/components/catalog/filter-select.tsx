import { cn } from "@pryntkit/ui/lib/utils";
import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu } from "radix-ui";

export interface FilterOption {
  value: string;
  label: string;
}

/**
 * Styled single-choice dropdown (replaces the native <select>): a pill trigger showing a small label
 * and the current choice, and a rounded list with a check on the selected option. Keyboard accessible.
 */
export function FilterSelect({
  label,
  value,
  options,
  onChange,
  variant = "pill",
  align = "start",
  className,
}: {
  label: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
  /** "pill": bordered field (filters panel). "ghost": borderless text trigger (sort in the toolbar). */
  variant?: "pill" | "ghost";
  align?: "start" | "end";
  className?: string;
}) {
  // Radix radio items need a non-empty value, so "" (no filter) travels as a sentinel.
  const ANY = "__any";
  const selected = options.find((o) => o.value === value) ?? options[0];
  const isDefault = !value || selected?.value === options[0]?.value;

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={`${label}: ${selected?.label ?? ""}`}
        className={cn(
          "group inline-flex h-11 items-center gap-2 rounded-full text-left text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/30",
          variant === "pill"
            ? cn(
                "w-full justify-between border bg-white pr-3 pl-4 hover:border-primary/40 data-[state=open]:border-primary/60",
                !isDefault && "border-primary/40 bg-secondary/60",
              )
            : "px-3 hover:text-primary-text data-[state=open]:text-primary-text",
          className,
        )}
      >
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="shrink-0 text-muted-foreground">{label}:</span>
          <span className={cn("truncate font-medium", !isDefault && variant === "pill" && "text-primary-text")}>{selected?.label}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden />
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={8}
          className="z-50 max-h-[min(22rem,var(--radix-dropdown-menu-content-available-height))] min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto rounded-2xl border bg-popover p-1.5 shadow-[0_16px_40px_-12px_rgb(11_27_63/0.25)] data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-[11px] font-medium tracking-[0.15em] text-muted-foreground uppercase">
            {label}
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={selected?.value || ANY} onValueChange={(v) => onChange(v === ANY ? "" : v)}>
            {options.map((o) => (
              <DropdownMenu.RadioItem
                key={o.value || ANY}
                value={o.value || ANY}
                className="relative flex cursor-pointer items-center justify-between gap-6 rounded-xl px-3 py-2.5 text-sm outline-none select-none data-[highlighted]:bg-secondary data-[state=checked]:font-medium data-[state=checked]:text-primary-text"
              >
                {o.label}
                <DropdownMenu.ItemIndicator>
                  <Check className="size-4" aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
