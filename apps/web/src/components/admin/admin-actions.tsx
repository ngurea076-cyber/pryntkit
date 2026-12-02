"use client";

import { Button } from "@pryntkit/ui/components/button";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { apiFetch } from "@/lib/api";

function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>, done?: (r: unknown) => string | null) =>
    startTransition(async () => {
      setMessage(null);
      try {
        const r = await fn();
        setMessage(done ? done(r) : null);
        router.refresh();
      } catch (e) {
        setMessage((e as Error).message);
      }
    });
  return { pending, message, run };
}

/** Re-checks a payment with Paystack and applies the verified result. */
export function ReconcileButton({ reference }: { reference: string }) {
  const { pending, message, run } = useAction();
  return (
    <div className="grid gap-1">
      <Button
        size="sm"
        variant="secondary"
        loading={pending}
        onClick={() =>
          run(
            () => apiFetch<{ status: string }>(`/admin/payments/${encodeURIComponent(reference)}/reconcile`, { method: "POST" }),
            (r) => `Result: ${(r as { status: string }).status}`,
          )
        }
      >
        Re-check
      </Button>
      {message && <span className="text-xs text-muted-foreground">{message}</span>}
    </div>
  );
}

export function MessageStatusButtons({ id, status }: { id: string; status: "NEW" | "READ" | "ARCHIVED" }) {
  const { pending, message, run } = useAction();
  const set = (s: string) => run(() => apiFetch(`/admin/contact-messages/${id}`, { method: "PATCH", body: JSON.stringify({ status: s }) }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "NEW" && (
        <Button size="sm" variant="secondary" loading={pending} onClick={() => set("READ")}>Mark as read</Button>
      )}
      {status !== "ARCHIVED" ? (
        <Button size="sm" variant="ghost" loading={pending} onClick={() => set("ARCHIVED")}>Archive</Button>
      ) : (
        <Button size="sm" variant="ghost" loading={pending} onClick={() => set("READ")}>Unarchive</Button>
      )}
      {message && <span className="text-xs text-destructive">{message}</span>}
    </div>
  );
}
