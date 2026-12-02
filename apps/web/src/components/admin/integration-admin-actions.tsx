"use client";

import { Button } from "@pryntkit/ui/components/button";
import { useState } from "react";
import { ErrorText, send, useAction } from "@/components/organizer/ui";

/** Suspend / reactivate an integration and set its rate limit. */
export function IntegrationAdminActions({ id, status, rateLimit }: { id: string; status: string; rateLimit: number }) {
  const a = useAction();
  const [limit, setLimit] = useState(String(rateLimit));
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-1">
        <input aria-label="Requests per minute" type="number" min={1} max={10000} value={limit} onChange={(e) => setLimit(e.target.value)} className="h-8 w-20 rounded-md bg-secondary px-2 text-xs" />
        <Button size="sm" variant="ghost" loading={a.busy} onClick={() => void a.run(() => send(`/admin/integrations/${id}`, "PATCH", { rateLimitPerMinute: Number(limit) }))}>
          Set limit
        </Button>
      </div>
      {status === "ACTIVE" ? (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const reason = prompt("Why is this integration being suspended? (shown to the owner)");
            if (reason) void a.run(() => send(`/admin/integrations/${id}`, "PATCH", { status: "SUSPENDED", suspendedReason: reason }));
          }}
        >
          Suspend
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => void a.run(() => send(`/admin/integrations/${id}`, "PATCH", { status: "ACTIVE" }))}>
          Reactivate
        </Button>
      )}
      <ErrorText error={a.error} />
    </div>
  );
}

/** Immediately revoke a (possibly compromised) API key. */
export function KeySuspend({ credentialId }: { credentialId: string }) {
  const a = useAction();
  return (
    <button
      type="button"
      className="text-destructive underline"
      onClick={() => {
        const reason = prompt("Reason for revoking this key (e.g. leaked in a public repository)");
        if (reason && reason.trim().length >= 3) void a.run(() => send(`/admin/integration-keys/${credentialId}/revoke`, "POST", { reason }));
      }}
    >
      {a.busy ? "…" : "revoke"}
    </button>
  );
}

/** Complimentary capacity (audited) for support cases. Paid capacity comes only from Paystack. */
export function CapacityGrant({ campaignId }: { campaignId: string }) {
  const a = useAction();
  const [units, setUnits] = useState("");
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={async (e) => {
        e.preventDefault();
        const note = prompt("Reason for this complimentary capacity (recorded in the audit log)");
        if (note && note.trim().length >= 3 && (await a.run(() => send(`/admin/event-campaigns/${campaignId}/capacity-grants`, "POST", { units: Number(units), note })))) setUnits("");
      }}
    >
      <input aria-label="Posters to add" type="number" min={1} max={100000} value={units} onChange={(e) => setUnits(e.target.value)} className="h-8 w-20 rounded-md bg-secondary px-2 text-xs" />
      <Button size="sm" variant="ghost" type="submit" disabled={!units} loading={a.busy}>
        Add
      </Button>
      <ErrorText error={a.error} />
    </form>
  );
}
