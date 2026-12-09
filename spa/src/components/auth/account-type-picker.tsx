import { cn } from "@pryntkit/ui/lib/utils";
import { CalendarDays, Check, Palette } from "lucide-react";

export type AccountType = "personal" | "creator";

export const ACCOUNT_TYPE_OPTIONS: { id: AccountType; title: string; body: string; icon: typeof Palette }[] = [
  { id: "personal", title: "Personal", body: "Design, personalize and download templates.", icon: Palette },
  { id: "creator", title: "Creator", body: "Everything in Personal, plus event poster campaigns for your attendees.", icon: CalendarDays },
];

/** Two option cards: Personal or Creator (radio group). */
export function AccountTypePicker({ value, onChange, disabled }: { value: AccountType; onChange: (v: AccountType) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Account type" className="grid gap-2 sm:grid-cols-2">
      {ACCOUNT_TYPE_OPTIONS.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(o.id)}
            className={cn(
              "relative grid content-start gap-1.5 rounded-2xl border p-3.5 text-left transition-colors disabled:opacity-60",
              active ? "border-primary bg-secondary/70" : "bg-white hover:border-primary/40",
            )}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <o.icon className="size-4 text-primary-text" aria-hidden />
              {o.title}
            </span>
            <span className="pr-4 text-xs leading-snug text-muted-foreground">{o.body}</span>
            {active && <Check className="absolute top-3.5 right-3.5 size-4 text-primary-text" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
