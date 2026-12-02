"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Badge, Checkbox, Label } from "@pryntkit/ui/components/primitives";
import Link from "next/link";
import { useState } from "react";
import { dt, ErrorText, LinesInput, REASONS, Section, SelectInput, send, Stat, TextInput, useAction } from "./ui";

type Mode = "PUBLIC" | "TICKET_REQUIRED" | "CATEGORY_RESTRICTED" | "ALLOWLIST_RESTRICTED";
type FieldMode = "EDITABLE" | "READ_ONLY" | "HIDDEN" | "REQUIRED";

export interface CampaignDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ENDED";
  environment: "LIVE" | "SANDBOX";
  capacity: number;
  usedCount: number;
  lowCapacityThreshold: number;
  revisionLimit: number;
  revokedPosterPolicy: "KEEP_AVAILABLE" | "BLOCK_DOWNLOADS";
  startsAt: string | null;
  endsAt: string | null;
  groupId: string | null;
  publicUrl: string;
  template: { title: string; slug: string };
  eligibilityRule: {
    accessMode: Mode;
    allowedIntegrationIds: string[];
    allowedEventIds: string[];
    allowedCategoryIds: string[];
    allowedCategoryNames: string[];
    permittedStatuses: string[];
    allowedTicketKeys: string[];
    configuration: { attributeEquals?: Record<string, string[]> };
  } | null;
  fields: { key: string; label: string; type: string; required: boolean }[];
  fieldPolicies: Record<string, { mode: FieldMode; source?: string }>;
  ticketSources: Record<string, string>;
  stats: { participants: number; finalized: number; rendering: number; failed: number; remaining: number; allowed24h: number; denied24h: number; errors24h: number };
  capacityHistory: { id: string; kind: string; units: number; note: string | null; createdAt: string }[];
  packages: Record<string, { label: string; units: number; priceCents: number }>;
}

const kes = (cents: number) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(cents / 100);
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "PUBLIC", label: "Anyone with the link", hint: "Guests personalise without a ticket, up to the campaign's capacity." },
  { value: "TICKET_REQUIRED", label: "Verified ticket holders", hint: "Any valid ticket for your event." },
  { value: "CATEGORY_RESTRICTED", label: "Ticket categories", hint: "Only the ticket categories you choose (for example VIP)." },
  { value: "ALLOWLIST_RESTRICTED", label: "Approved tickets only", hint: "Only the ticket IDs you list (for example speakers)." },
];

export function CampaignManager({
  campaign: c,
  integrations,
  groups,
  activity,
  participants,
}: {
  campaign: CampaignDetail;
  integrations: { id: string; name: string; integrationType: string }[];
  groups: { id: string; name: string; onePosterPerTicket: boolean }[];
  activity: { data: { id: string; action: string; outcome: string; reasonCode: string; externalTicketId: string | null; createdAt: string }[]; summary: { outcome: string; reasonCode: string; count: number }[] };
  participants: { id: string; source: string; status: string; renderCount: number; createdAt: string; finalizedAt: string | null; renderError: string | null; ticket: { externalTicketId: string; ticket: { categoryName: string | null; status: string } } | null }[];
}) {
  const status = useAction();
  const buy = useAction();
  const low = c.stats.remaining <= c.lowCapacityThreshold;

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <Link href="/dashboard/events" className="text-xs text-muted-foreground hover:text-foreground">
            ← Event posters
          </Link>
          <h1 className="text-[28px] font-medium">{c.name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant={c.status === "ACTIVE" ? "success" : "secondary"}>{c.status.toLowerCase()}</Badge>
            {c.environment === "SANDBOX" && <Badge variant="outline">Sandbox</Badge>}
            Template: {c.template.title}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.status !== "ACTIVE" && c.status !== "ENDED" && (
            <Button onClick={() => status.run(() => send(`/organizer/campaigns/${c.id}`, "PATCH", { status: "ACTIVE" }))} loading={status.busy}>
              Open campaign
            </Button>
          )}
          {c.status === "ACTIVE" && (
            <Button variant="secondary" onClick={() => status.run(() => send(`/organizer/campaigns/${c.id}`, "PATCH", { status: "PAUSED" }))} loading={status.busy}>
              Pause
            </Button>
          )}
          {c.status !== "ENDED" && (
            <Button
              variant="ghost"
              onClick={() => {
                if (confirm("End this campaign? No new posters can be created. Existing posters stay downloadable.")) void status.run(() => send(`/organizer/campaigns/${c.id}`, "PATCH", { status: "ENDED" }));
              }}
            >
              End
            </Button>
          )}
        </div>
      </div>
      <ErrorText error={status.error} />

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Posters created" value={`${c.usedCount} / ${c.capacity}`} />
        <Stat label="Uses left" value={c.stats.remaining} tone={c.stats.remaining === 0 ? "bad" : low ? "warn" : undefined} />
        <Stat label="Allowed (24 h)" value={c.stats.allowed24h} />
        <Stat label="Rejected (24 h)" value={c.stats.denied24h + c.stats.errors24h} tone={c.stats.errors24h ? "warn" : undefined} />
      </div>

      <div className="grid gap-2 rounded-md bg-surface p-4 text-sm">
        <p className="font-medium">Campaign link</p>
        <code className="break-all font-mono text-xs">{c.publicUrl}</code>
        <p className="text-xs text-muted-foreground">
          {c.eligibilityRule?.accessMode === "PUBLIC" || !c.eligibilityRule
            ? "Share this link: anyone who has it can create a poster."
            : "Ticket-only: this link alone doesn't let anyone in. Attendees open the editor from your ticketing website, which checks their ticket first."}
        </p>
      </div>

      <Section title="Capacity" description="Each attendee uses one poster the first time their poster is created. Downloads, retries after errors and allowed changes are free.">
        {c.environment === "SANDBOX" ? (
          <p className="text-sm text-muted-foreground">Sandbox campaigns come with free test capacity. Posters are watermarked.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            {Object.entries(c.packages).map(([key, p]) => (
              <div key={key} className="grid gap-2 rounded-md border p-4">
                <p className="font-medium">{p.label}</p>
                <p className="text-sm text-muted-foreground">
                  {p.units.toLocaleString("en-KE")} posters · {kes(p.priceCents)}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={buy.busy}
                  disabled={c.status === "ENDED"}
                  onClick={async () => {
                    const r = await buy.run(() => send<{ authorizationUrl: string }>(`/organizer/campaigns/${c.id}/capacity/checkout`, "POST", { package: key }), { refresh: false });
                    if (r) window.location.href = r.authorizationUrl;
                  }}
                >
                  Buy with Paystack
                </Button>
              </div>
            ))}
          </div>
        )}
        <ErrorText error={buy.error} />
        {c.capacityHistory.length > 0 && (
          <ul className="grid gap-1 text-xs text-muted-foreground">
            {c.capacityHistory.map((h) => (
              <li key={h.id}>
                +{h.units} · {h.kind.replaceAll("_", " ").toLowerCase()} · {dt.format(new Date(h.createdAt))}
                {h.note && ` · ${h.note}`}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <SettingsForm c={c} groups={groups} />
      <AccessForm c={c} integrations={integrations} />
      <FieldsForm c={c} />

      <Section title="Ticket checks" description="Every verification, launch and finalization decision for this campaign.">
        {activity.summary.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {activity.summary.map((s) => (
              <Badge key={`${s.outcome}-${s.reasonCode}`} variant={s.outcome === "ALLOWED" ? "success" : "secondary"}>
                {REASONS[s.reasonCode] ?? s.reasonCode}: {s.count}
              </Badge>
            ))}
          </div>
        )}
        <SimpleTable
          empty="No ticket checks yet."
          head={["When", "Step", "Ticket", "Result"]}
          rows={activity.data.slice(0, 50).map((l) => [dt.format(new Date(l.createdAt)), l.action, l.externalTicketId ?? "—", REASONS[l.reasonCode] ?? l.reasonCode])}
        />
      </Section>

      <Section title="Participants" description={`${c.stats.participants} started · ${c.stats.finalized} posters created${c.stats.failed ? ` · ${c.stats.failed} failed (retryable)` : ""}`}>
        <SimpleTable
          empty="Nobody has started a poster yet."
          head={["Started", "Via", "Ticket", "Status"]}
          rows={participants.slice(0, 100).map((p) => [
            dt.format(new Date(p.createdAt)),
            p.source.toLowerCase(),
            p.ticket ? `${p.ticket.externalTicketId}${p.ticket.ticket.categoryName ? ` · ${p.ticket.ticket.categoryName}` : ""}${p.ticket.ticket.status !== "VALID" ? ` · ${p.ticket.ticket.status.toLowerCase()}` : ""}` : "guest",
            `${p.status.toLowerCase()}${p.renderCount > 1 ? ` · ${p.renderCount - 1} change(s)` : ""}${p.renderError ? ` · ${p.renderError}` : ""}`,
          ])}
        />
      </Section>
    </div>
  );
}

function SimpleTable({ head, rows, empty }: { head: string[]; rows: string[][]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-surface text-left text-xs text-muted-foreground">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j} className="px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SettingsForm({ c, groups }: { c: CampaignDetail; groups: { id: string; name: string; onePosterPerTicket: boolean }[] }) {
  const a = useAction();
  const g = useAction();
  const [form, setForm] = useState({
    name: c.name,
    description: c.description ?? "",
    startsAt: toLocal(c.startsAt),
    endsAt: toLocal(c.endsAt),
    lowCapacityThreshold: String(c.lowCapacityThreshold),
    revisionLimit: String(c.revisionLimit),
    revokedPosterPolicy: c.revokedPosterPolicy,
    groupId: c.groupId ?? "",
  });
  const [groupName, setGroupName] = useState("");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Section title="Settings">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void a.run(() =>
            send(`/organizer/campaigns/${c.id}`, "PATCH", {
              name: form.name,
              description: form.description || null,
              startsAt: fromLocal(form.startsAt),
              endsAt: fromLocal(form.endsAt),
              lowCapacityThreshold: Number(form.lowCapacityThreshold),
              revisionLimit: Number(form.revisionLimit),
              revokedPosterPolicy: form.revokedPosterPolicy,
              groupId: form.groupId || null,
            }),
          );
        }}
      >
        <TextInput label="Name" value={form.name} onChange={set("name")} required minLength={3} maxLength={80} />
        <TextInput label="Short description (shown to attendees)" value={form.description} onChange={set("description")} maxLength={500} />
        <TextInput label="Opens" type="datetime-local" value={form.startsAt} onChange={set("startsAt")} hint="Optional. East Africa Time in your browser's clock." />
        <TextInput label="Closes" type="datetime-local" value={form.endsAt} onChange={set("endsAt")} error={a.fieldErrors.endsAt} hint="After this, no new posters; existing ones stay downloadable." />
        <TextInput label="Warn when uses left drop to" type="number" min={0} value={form.lowCapacityThreshold} onChange={set("lowCapacityThreshold")} />
        <TextInput label="Changes allowed after creating a poster" type="number" min={0} max={10} value={form.revisionLimit} onChange={set("revisionLimit")} hint="Changes never use capacity." />
        <SelectInput
          label="If a ticket is revoked after its poster was made"
          value={form.revokedPosterPolicy}
          onChange={set("revokedPosterPolicy")}
          options={[
            { value: "KEEP_AVAILABLE", label: "Keep the poster downloadable" },
            { value: "BLOCK_DOWNLOADS", label: "Stop downloads (the file is kept)" },
          ]}
        />
        <SelectInput
          label="Event group"
          value={form.groupId}
          onChange={set("groupId")}
          hint="Campaigns in a group can share a one-poster-per-ticket limit (e.g. VIP, Delegate and Regular)."
          options={[{ value: "", label: "No group" }, ...groups.map((x) => ({ value: x.id, label: `${x.name}${x.onePosterPerTicket ? " · one poster per ticket" : ""}` }))]}
        />
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" loading={a.busy}>
            Save settings
          </Button>
          <ErrorText error={a.error} />
        </div>
      </form>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await g.run(() => send("/organizer/campaign-groups", "POST", { name: groupName, onePosterPerTicket: true }))) setGroupName("");
        }}
      >
        <div className="min-w-60 flex-1">
          <TextInput label="New event group" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Summit 2027" minLength={2} maxLength={80} />
        </div>
        <Button type="submit" variant="secondary" loading={g.busy} disabled={groupName.trim().length < 2}>
          Create group
        </Button>
        <ErrorText error={g.error} />
      </form>
    </Section>
  );
}

function AccessForm({ c, integrations }: { c: CampaignDetail; integrations: { id: string; name: string; integrationType: string }[] }) {
  const a = useAction();
  const r = c.eligibilityRule;
  const [mode, setMode] = useState<Mode>(r?.accessMode ?? "PUBLIC");
  const [ints, setInts] = useState<string[]>(r?.allowedIntegrationIds ?? []);
  const [events, setEvents] = useState<string[]>(r?.allowedEventIds ?? []);
  const [catIds, setCatIds] = useState<string[]>(r?.allowedCategoryIds ?? []);
  const [catNames, setCatNames] = useState<string[]>(r?.allowedCategoryNames ?? []);
  const [statuses, setStatuses] = useState<string[]>(r?.permittedStatuses ?? ["VALID", "CHECKED_IN"]);
  const [allow, setAllow] = useState<string[]>(r?.allowedTicketKeys ?? []);
  const [attrs, setAttrs] = useState<string[]>(Object.entries(r?.configuration.attributeEquals ?? {}).map(([k, v]) => `${k}=${v.join("|")}`));
  const ticketMode = mode !== "PUBLIC";

  return (
    <Section title="Ticket access" description="Who may create this poster. Ticket details always come from your ticketing system — never from what an attendee types.">
      <form
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          const attributeEquals = Object.fromEntries(
            attrs
              .map((l) => l.split("="))
              .filter((p) => p.length === 2 && p[0] && p[1])
              .map(([k, v]) => [k!.trim(), v!.split("|").map((s) => s.trim()).filter(Boolean)]),
          );
          void a.run(() =>
            send(`/organizer/campaigns/${c.id}/eligibility`, "PUT", {
              accessMode: mode,
              allowedIntegrationIds: ints,
              allowedEventIds: events,
              allowedCategoryIds: catIds,
              allowedCategoryNames: catNames,
              permittedStatuses: statuses,
              allowedTicketKeys: allow,
              configuration: Object.keys(attributeEquals).length ? { attributeEquals } : {},
            }),
          );
        }}
      >
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-medium">Access mode</legend>
          {MODES.map((m) => (
            <label key={m.value} className="flex cursor-pointer gap-3 rounded-md border p-3 has-[:checked]:border-ink">
              <input type="radio" name="mode" value={m.value} checked={mode === m.value} onChange={() => setMode(m.value)} className="mt-1 accent-ink" />
              <span>
                <span className="block text-sm font-medium">{m.label}</span>
                <span className="block text-xs text-muted-foreground">{m.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Connected integrations</legend>
          {integrations.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No {c.environment === "SANDBOX" ? "sandbox" : "live"} integrations yet.{" "}
              <Link href="/dashboard/integrations" className="underline">
                Create one
              </Link>
              .
            </p>
          ) : (
            integrations.map((i) => (
              <Label key={i.id} className="font-normal">
                <Checkbox checked={ints.includes(i.id)} onCheckedChange={(v) => setInts((s) => (v ? [...s, i.id] : s.filter((x) => x !== i.id)))} />
                {i.name} <span className="text-xs text-muted-foreground">({i.integrationType.replace("_", " ").toLowerCase()})</span>
              </Label>
            ))
          )}
          {a.fieldErrors.allowedIntegrationIds && <p className="text-xs text-destructive">{a.fieldErrors.allowedIntegrationIds}</p>}
          <p className="text-xs text-muted-foreground">Only these integrations' API keys can use this campaign.</p>
        </fieldset>

        {ticketMode && (
          <div className="grid gap-4 sm:grid-cols-2">
            <LinesInput label="Event IDs" hint={a.fieldErrors.allowedEventIds ?? "As in your ticketing system, one per line."} value={events} onChange={setEvents} placeholder="EVT-2027-001" />
            <fieldset className="grid content-start gap-2">
              <legend className="mb-1 text-sm font-medium">Ticket statuses that qualify</legend>
              {["VALID", "CHECKED_IN"].map((s) => (
                <Label key={s} className="font-normal">
                  <Checkbox checked={statuses.includes(s)} onCheckedChange={(v) => setStatuses((x) => (v ? [...x, s] : x.filter((y) => y !== s)))} />
                  {s === "VALID" ? "Valid" : "Checked in"}
                </Label>
              ))}
              <p className="text-xs text-muted-foreground">Cancelled, refunded, revoked and transferred tickets never qualify.</p>
            </fieldset>
          </div>
        )}
        {mode === "CATEGORY_RESTRICTED" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <LinesInput label="Allowed category IDs" hint={a.fieldErrors.allowedCategoryIds ?? "Preferred: stable IDs from your ticketing system."} value={catIds} onChange={setCatIds} placeholder="cat-vip" />
            <LinesInput label="Allowed category names (fallback)" hint="Only used for tickets that have no category ID." value={catNames} onChange={setCatNames} placeholder="VIP" />
          </div>
        )}
        {mode === "ALLOWLIST_RESTRICTED" && (
          <LinesInput label="Approved tickets" hint={a.fieldErrors.allowedTicketKeys ?? 'One per line as "eventId:ticketId".'} value={allow} onChange={setAllow} rows={5} placeholder="EVT-2027-001:TKT-1001" />
        )}
        {ticketMode && (
          <LinesInput label="Required ticket attributes (optional)" hint='One per line: attribute=value or attribute=value1|value2 (attributes must be allowed on the integration).' value={attrs} onChange={setAttrs} placeholder="track=main" />
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" loading={a.busy}>
            Save ticket access
          </Button>
          <ErrorText error={a.error} />
        </div>
      </form>
    </Section>
  );
}

function FieldsForm({ c }: { c: CampaignDetail }) {
  const a = useAction();
  const [policies, setPolicies] = useState(c.fieldPolicies);
  const textual = (t: string) => ["text", "multiline", "select"].includes(t);
  return (
    <Section title="Fields & autofill" description="Fill template fields from verified ticket data and choose what attendees may change. Ticket IDs, contact details and payment data are never offered.">
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const clean = Object.fromEntries(Object.entries(policies).filter(([, p]) => p.mode !== "EDITABLE" || p.source));
          void a.run(() => send(`/organizer/campaigns/${c.id}/field-policies`, "PUT", clean));
        }}
      >
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Template field</th>
                <th className="px-3 py-2 font-medium">Filled from ticket</th>
                <th className="px-3 py-2 font-medium">Attendee can</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {c.fields.map((f) => {
                const p = policies[f.key] ?? { mode: "EDITABLE" as FieldMode };
                const update = (patch: Partial<{ mode: FieldMode; source?: string }>) => setPolicies((x) => ({ ...x, [f.key]: { ...p, ...patch } }));
                return (
                  <tr key={f.key}>
                    <td className="px-3 py-2">
                      {f.label} <span className="text-xs text-muted-foreground">({f.type})</span>
                      {a.fieldErrors[f.key] && <p className="text-xs text-destructive">{a.fieldErrors[f.key]}</p>}
                    </td>
                    <td className="px-3 py-2">
                      <select
                        aria-label={`Ticket data for ${f.label}`}
                        className="h-9 rounded-md bg-secondary px-2 text-sm disabled:opacity-50"
                        value={p.source ?? ""}
                        disabled={!textual(f.type)}
                        onChange={(e) => update({ source: e.target.value || undefined })}
                      >
                        <option value="">— Nothing —</option>
                        {Object.entries(c.ticketSources).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <select aria-label={`Attendee access for ${f.label}`} className="h-9 rounded-md bg-secondary px-2 text-sm" value={p.mode} onChange={(e) => update({ mode: e.target.value as FieldMode })}>
                        <option value="EDITABLE">Edit</option>
                        <option value="REQUIRED">Edit (required)</option>
                        <option value="READ_ONLY">See only (locked)</option>
                        <option value="HIDDEN">Nothing (hidden)</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Hidden fields are still printed on the poster with the ticket value or the template default — attendees just can&apos;t see or change them.</p>
        <div className="flex items-center gap-3">
          <Button type="submit" loading={a.busy}>
            Save fields
          </Button>
          <ErrorText error={a.error} />
        </div>
      </form>
    </Section>
  );
}
