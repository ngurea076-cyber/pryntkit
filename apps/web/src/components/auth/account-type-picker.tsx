"use client";

import { cn } from "@pryntkit/ui/lib/utils";
import { CalendarDays, Check, Palette } from "lucide-react";

export type AccountType = "personal" | "creator";

export const ACCOUNT_TYPE_OPTIONS: { id: AccountType; title: string; body: string; icon: typeof Palette }[] = [
  { id: "personal", title: "Personal", body: "Design, personalize and download templates.", icon: Palette },
  { id: "creator", title: "Creator", body: "Everything in Personal, plus event poster campaigns for your attendees.", icon: CalendarDays },
];

/** Compact account-type switch with a short description for each account. */
export function AccountTypePicker({ value, onChange, disabled }: { value: AccountType; onChange: (v: AccountType) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Account type" className="grid grid-cols-2 gap-2">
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
            title={o.body}
            className={cn(
              "grid min-h-[68px] content-center justify-items-start gap-1 rounded-xl border px-3 py-2 text-left transition-colors disabled:opacity-60",
              active ? "border-primary/40 bg-secondary/70 text-foreground" : "border-border bg-card text-muted-foreground hover:border-primary/30",
            )}
          >
            <span className="flex w-full items-center gap-1.5 text-xs font-medium">
              <o.icon className={cn("size-3.5", active && "text-primary")} aria-hidden />
              {o.title}
              {active && <Check className="ml-auto size-3 text-primary" aria-hidden />}
            </span>
            <span className="text-[10px] leading-snug text-muted-foreground">{o.id === "personal" ? "Design and download templates." : "Create campaigns for your events."}</span>
          </button>
        );
      })}
    </div>
  );
}
