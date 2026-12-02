"use client";

import { Button } from "@pryntkit/ui/components/button";
import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AccountTypePicker, type AccountType } from "@/components/auth/account-type-picker";
import { authClient } from "@/lib/auth-client";

async function switchTo(type: AccountType): Promise<string | null> {
  const { error } = await authClient.updateUser({ accountType: type });
  return error ? (error.message ?? "Couldn't switch account type") : null;
}

/** Account settings: switch between Personal and Creator (applies immediately). */
export function AccountTypeSection({ current }: { current: AccountType }) {
  const router = useRouter();
  const [value, setValue] = useState<AccountType>(current);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function change(next: AccountType) {
    if (next === value || busy) return;
    setBusy(true);
    setMessage(null);
    const error = await switchTo(next);
    if (error) {
      setMessage({ kind: "error", text: error });
    } else {
      setValue(next);
      setMessage({ kind: "ok", text: next === "creator" ? "You're now a creator. Event tools are in your dashboard menu." : "Switched to a personal account." });
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <section className="grid gap-4 rounded-2xl border p-5" aria-labelledby="account-type-heading">
      <div className="grid gap-1">
        <h2 id="account-type-heading" className="text-lg font-medium">
          Account type
        </h2>
        <p className="text-sm text-muted-foreground">Switch any time. Your designs, purchases and events are kept either way.</p>
      </div>
      <AccountTypePicker value={value} onChange={change} disabled={busy} />
      {message && <p className={message.kind === "ok" ? "text-sm text-success" : "text-sm text-destructive"}>{message.text}</p>}
    </section>
  );
}

/** Shown on event pages for personal accounts: explains and offers a one-click switch. */
export function CreatorUpsell() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mx-auto grid max-w-lg justify-items-center gap-4 rounded-[1.75rem] border bg-surface/60 px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-linear-to-b from-primary to-accent text-white">
        <CalendarDays className="size-6" />
      </span>
      <h1 className="text-2xl font-medium tracking-tight">Event tools are for creator accounts</h1>
      <p className="text-sm text-muted-foreground">
        Creators run poster campaigns for their events, connect ticketing and manage their own poster templates. Switching is free and you can switch back
        any time.
      </p>
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const err = await switchTo("creator");
          if (err) {
            setError(err);
            setBusy(false);
          } else router.refresh();
        }}
      >
        Switch to a creator account
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
