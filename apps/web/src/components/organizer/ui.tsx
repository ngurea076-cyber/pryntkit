"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { cn } from "@pryntkit/ui/lib/utils";
import { Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export function Section({ title, description, children, actions }: { title: string; description?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="grid gap-4 border-t pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">{title}</h2>
          {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function TextInput({ label, hint, error, ...props }: React.ComponentProps<typeof Input> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <Input id={id} aria-invalid={!!error} {...props} />
    </Field>
  );
}

export function SelectInput({ label, hint, options, ...props }: React.ComponentProps<"select"> & { label: string; hint?: string; options: { value: string; label: string }[] }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <select id={id} className="h-10 rounded-md bg-secondary px-3 text-sm" {...props}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function LinesInput({ label, hint, value, onChange, rows = 3, placeholder }: { label: string; hint?: string; value: string[]; onChange: (v: string[]) => void; rows?: number; placeholder?: string }) {
  const id = useId();
  const [text, setText] = useState(value.join("\n"));
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <textarea
        id={id}
        rows={rows}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value.split(/[\n,]/).map((s) => s.trim()).filter(Boolean));
        }}
        className="rounded-md bg-secondary px-3 py-2 font-mono text-sm"
      />
    </Field>
  );
}

export interface ActionState {
  busy: boolean;
  error: string | null;
  fieldErrors: Record<string, string>;
}

/** Runs an API call, shows its error, and refreshes server data on success. */
export function useAction() {
  const router = useRouter();
  const [state, setState] = useState<ActionState>({ busy: false, error: null, fieldErrors: {} });
  async function run<T>(fn: () => Promise<T>, opts: { refresh?: boolean } = {}): Promise<T | null> {
    setState({ busy: true, error: null, fieldErrors: {} });
    try {
      const result = await fn();
      setState({ busy: false, error: null, fieldErrors: {} });
      if (opts.refresh !== false) router.refresh();
      return result;
    } catch (e) {
      const issues = e instanceof ApiError ? e.issues : undefined;
      const fieldErrors = (e as { fieldErrors?: Record<string, string> }).fieldErrors ?? Object.fromEntries((issues ?? []).map((i) => [i.path, i.message]));
      setState({ busy: false, error: e instanceof Error ? e.message : "Something went wrong", fieldErrors });
      return null;
    }
  }
  return { ...state, run };
}

/** JSON request with field errors preserved (apiFetch only keeps the message). */
export async function send<T>(path: `/${string}`, method: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method,
    credentials: "same-origin",
    headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as (T & { message?: string; fieldErrors?: Record<string, string>; issues?: { path: string; message: string }[] }) | null;
  if (!res.ok) {
    const err = new ApiError(res.status, typeof json?.message === "string" ? json.message : `Request failed (${res.status})`, json?.issues);
    Object.assign(err, { fieldErrors: json?.fieldErrors });
    throw err;
  }
  return json as T;
}

export { apiFetch };

export function ErrorText({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

/** A secret shown exactly once, with a copy button and a clear warning. */
export function SecretOnce({ label, value, onDone }: { label: string; value: string; onDone?: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-2 rounded-md border border-ink/20 bg-surface p-4" role="status">
      <p className="text-sm font-medium">{label}</p>
      <p className="text-xs text-muted-foreground">Copy it now and store it on your server (for example in an environment variable). It won&apos;t be shown again. Never put it in a website, app or browser code.</p>
      <div className="flex items-center gap-2">
        <code data-testid="secret-value" className="min-w-0 flex-1 truncate rounded bg-background px-2 py-1.5 font-mono text-xs">
          {value}
        </code>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(value).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
        </Button>
        {onDone && (
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Done
          </Button>
        )}
      </div>
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "warn" | "bad" }) {
  return (
    <div className="grid gap-0.5 rounded-md bg-surface p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-2xl font-medium tabular-nums", tone === "warn" && "text-warning", tone === "bad" && "text-destructive")}>{value}</p>
    </div>
  );
}

export const dt = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

export const REASONS: Record<string, string> = {
  OK: "Allowed",
  TICKET_REQUIRED: "No ticket",
  TICKET_NOT_FOUND: "Ticket not found",
  WRONG_EVENT: "Wrong event",
  TICKET_CANCELLED: "Cancelled",
  TICKET_REFUNDED: "Refunded",
  TICKET_REVOKED: "Revoked",
  TICKET_TRANSFERRED: "Transferred",
  TICKET_STATUS_NOT_PERMITTED: "Status not allowed",
  TICKET_NOT_YET_VALID: "Not yet valid",
  TICKET_EXPIRED: "Ticket expired",
  CATEGORY_NOT_ALLOWED: "Wrong ticket category",
  NOT_ON_ALLOWLIST: "Not on the list",
  ATTRIBUTE_MISMATCH: "Attribute mismatch",
  INTEGRATION_NOT_ALLOWED: "Integration not connected",
  INTEGRATION_SUSPENDED: "Integration suspended",
  PROVIDER_UNAVAILABLE: "Ticketing system unreachable",
};
