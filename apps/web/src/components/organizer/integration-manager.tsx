"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Badge, Checkbox, Label } from "@pryntkit/ui/components/primitives";
import Link from "next/link";
import { useState } from "react";
import { dt, ErrorText, LinesInput, REASONS, SecretOnce, Section, SelectInput, send, Stat, TextInput, useAction } from "./ui";

const SCOPES = ["campaigns:read", "tickets:verify", "tickets:sync", "posters:generate", "posters:read", "webhooks:manage"] as const;
const EVENTS = ["poster.finalized", "poster.render_failed", "campaign.capacity_low", "campaign.capacity_exhausted", "campaign.expired", "campaign.capacity_upgraded"] as const;
const MAPPING_KEYS = [
  ["status", "Ticket status *"],
  ["eventId", "Event ID"],
  ["ticketId", "Ticket ID"],
  ["categoryId", "Category ID"],
  ["categoryName", "Category name"],
  ["name", "Attendee name"],
  ["role", "Attendee role"],
  ["organization", "Organization"],
  ["validFrom", "Valid from"],
  ["validUntil", "Valid until"],
] as const;

export interface IntegrationDetail {
  id: string;
  name: string;
  status: "ACTIVE" | "SUSPENDED" | "REVOKED";
  suspendedReason: string | null;
  environment: "LIVE" | "SANDBOX";
  integrationType: "TICKET_SYNC" | "VERIFICATION_API" | "HYBRID";
  allowedAttributeKeys: string[];
  freshnessSeconds: number;
  rateLimitPerMinute: number;
  verification: {
    baseUrl: string;
    verifyPath: string;
    authType: "bearer" | "header" | "none";
    authHeaderName?: string;
    timeoutMs: number;
    retries: number;
    mapping: Record<string, string>;
    statusMap: Record<string, string>;
    hasSecret: boolean;
  } | null;
  webhook: { url: string | null; events: string[]; hasSecret: boolean };
  credentials: { id: string; keyPrefix: string; scopes: string[]; expiresAt: string | null; revokedAt: string | null; revokedReason: string | null; lastUsedAt: string | null; createdAt: string; active: boolean }[];
  campaigns: { id: string; name: string; status: string; accessMode: string }[];
  stats: { tickets: number; postersFinalized: number; allowed24h: number; denied24h: number; errors24h: number };
}

export function IntegrationManager({
  integration: i,
  deliveries,
  tickets,
  logs,
  campaigns,
}: {
  integration: IntegrationDetail;
  deliveries: { id: string; eventId: string; eventType: string; deliveryStatus: string; attemptCount: number; nextAttemptAt: string | null; lastStatusCode: number | null; lastError: string | null; createdAt: string }[];
  tickets: { id: string; externalEventId: string; externalTicketId: string; categoryId: string | null; categoryName: string | null; status: string; source: string; sourceVersion: number; lastVerifiedAt: string }[];
  logs: { id: string; action: string; outcome: string; reasonCode: string; externalEventId: string | null; externalTicketId: string | null; createdAt: string }[];
  campaigns: { id: string; name: string }[];
}) {
  const revoke = useAction();
  const active = i.status === "ACTIVE";
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <Link href="/dashboard/integrations" className="text-xs text-muted-foreground hover:text-foreground">
            ← Integrations
          </Link>
          <h1 className="text-[28px] font-medium">{i.name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant={active ? "success" : "secondary"}>{i.status.toLowerCase()}</Badge>
            {i.environment === "SANDBOX" ? <Badge variant="outline">Sandbox</Badge> : <Badge variant="outline">Live</Badge>}
            Integration ID <code className="font-mono text-xs">{i.id}</code>
          </p>
          {i.suspendedReason && <p className="text-sm text-destructive">Suspended: {i.suspendedReason}</p>}
        </div>
        {i.status !== "REVOKED" && (
          <Button
            variant="ghost"
            loading={revoke.busy}
            onClick={() => {
              if (confirm("Revoke this integration? All its keys stop working immediately. Posters already created are kept.")) void revoke.run(() => send(`/developer/integrations/${i.id}/revoke`, "POST"));
            }}
          >
            Revoke integration
          </Button>
        )}
      </div>
      <ErrorText error={revoke.error} />

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Tickets known" value={i.stats.tickets} />
        <Stat label="Posters created" value={i.stats.postersFinalized} />
        <Stat label="Allowed (24 h)" value={i.stats.allowed24h} />
        <Stat label="Rejected / errors (24 h)" value={`${i.stats.denied24h} / ${i.stats.errors24h}`} tone={i.stats.errors24h ? "warn" : undefined} />
      </div>

      <Keys i={i} />
      <Settings i={i} />
      {i.integrationType !== "TICKET_SYNC" && <Verification i={i} />}
      <Webhook i={i} deliveries={deliveries} />
      <TestVerification i={i} campaigns={campaigns} />

      <Section title="Campaigns using this integration">
        {i.campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            None yet. Open a campaign&apos;s <em>Ticket access</em> settings and tick this integration.
          </p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {i.campaigns.map((c) => (
              <li key={c.id}>
                <Link href={`/dashboard/events/${c.id}`} className="underline underline-offset-4">
                  {c.name}
                </Link>{" "}
                <span className="text-xs text-muted-foreground">
                  · campaign ID <code className="font-mono">{c.id}</code> · {c.accessMode.replaceAll("_", " ").toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Tickets"
        description="Synchronized and provider-verified tickets (latest 200). Only eligibility and autofill data is stored."
        actions={i.environment === "SANDBOX" && i.status === "ACTIVE" ? <LoadFixtures id={i.id} /> : undefined}
      >
        <Table
          empty="No tickets yet."
          head={["Event", "Ticket", "Category", "Status", "Source", "Updated"]}
          rows={tickets.map((t) => [t.externalEventId, t.externalTicketId, t.categoryName ?? t.categoryId ?? "—", t.status.toLowerCase(), `${t.source === "SYNC" ? "sync" : "verified"} v${t.sourceVersion}`, dt.format(new Date(t.lastVerifiedAt))])}
        />
      </Section>

      <Section title="Verification log" description="Recent decisions, including rejections and provider errors.">
        <Table
          empty="Nothing yet."
          head={["When", "Step", "Ticket", "Result"]}
          rows={logs.slice(0, 100).map((l) => [dt.format(new Date(l.createdAt)), l.action, `${l.externalEventId ?? ""} ${l.externalTicketId ?? ""}`.trim() || "—", `${l.outcome.toLowerCase()} · ${REASONS[l.reasonCode] ?? l.reasonCode}`])}
        />
      </Section>
    </div>
  );
}

function LoadFixtures({ id }: { id: string }) {
  const a = useAction();
  return (
    <div className="flex items-center gap-2">
      <Button size="sm" variant="secondary" loading={a.busy} onClick={() => void a.run(() => send(`/developer/integrations/${id}/sandbox-fixtures`, "POST"))}>
        Load test tickets
      </Button>
      <ErrorText error={a.error} />
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: (string | React.ReactNode)[][]; empty: string }) {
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
          {rows.map((r, n) => (
            <tr key={n}>
              {r.map((cell, j) => (
                <td key={j} className="px-3 py-2 align-top">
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

function Keys({ i }: { i: IntegrationDetail }) {
  const a = useAction();
  const [revealed, setRevealed] = useState<string | null>(null);
  const [grace, setGrace] = useState("0");
  const [scopes, setScopes] = useState<string[]>(["campaigns:read", "tickets:verify", "tickets:sync", "posters:generate", "posters:read"]);
  const active = i.status === "ACTIVE";
  return (
    <Section title="API keys" description="Keys authenticate your server to our API. Keep them in server-side configuration only — never in a website, mobile app or browser code.">
      {revealed && <SecretOnce label="New API key" value={revealed} onDone={() => setRevealed(null)} />}
      <Table
        empty="No keys."
        head={["Key", "Scopes", "Last used", "State", ""]}
        rows={i.credentials.map((c) => [
          <code key="k" className="font-mono text-xs">
            {c.keyPrefix}_…
          </code>,
          <span key="s" className="text-xs">
            {c.scopes.join(", ")}
          </span>,
          c.lastUsedAt ? dt.format(new Date(c.lastUsedAt)) : "never",
          c.active ? (c.expiresAt ? `expires ${dt.format(new Date(c.expiresAt))}` : "active") : c.revokedReason ? `revoked (${c.revokedReason})` : "expired",
          c.active && active ? (
            <Button
              key="r"
              size="sm"
              variant="ghost"
              onClick={() => {
                if (confirm("Revoke this key? Requests using it fail immediately.")) void a.run(() => send(`/developer/integrations/${i.id}/keys/${c.id}`, "DELETE"));
              }}
            >
              Revoke
            </Button>
          ) : (
            ""
          ),
        ])}
      />
      {active && (
        <div className="grid gap-4 sm:grid-cols-2">
          <form
            className="grid content-start gap-3 rounded-md border p-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await a.run(() => send<{ apiKey: { key: string } }>(`/developer/integrations/${i.id}/rotate-key`, "POST", { graceMinutes: Number(grace) }));
              if (r) setRevealed(r.apiKey.key);
            }}
          >
            <p className="text-sm font-medium">Rotate key</p>
            <SelectInput
              label="Old keys keep working for"
              value={grace}
              onChange={(e) => setGrace(e.target.value)}
              options={[
                { value: "0", label: "Stop immediately" },
                { value: "60", label: "1 hour" },
                { value: "1440", label: "24 hours" },
              ]}
            />
            <Button type="submit" variant="secondary" loading={a.busy} className="justify-self-start">
              Rotate key
            </Button>
          </form>
          <form
            className="grid content-start gap-3 rounded-md border p-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await a.run(() => send<{ apiKey: { key: string } }>(`/developer/integrations/${i.id}/keys`, "POST", { scopes }));
              if (r) setRevealed(r.apiKey.key);
            }}
          >
            <p className="text-sm font-medium">Additional key with chosen scopes</p>
            <div className="grid grid-cols-2 gap-1">
              {SCOPES.map((s) => (
                <Label key={s} className="font-normal">
                  <Checkbox checked={scopes.includes(s)} onCheckedChange={(v) => setScopes((x) => (v ? [...x, s] : x.filter((y) => y !== s)))} />
                  <span className="font-mono text-xs">{s}</span>
                </Label>
              ))}
            </div>
            <Button type="submit" variant="secondary" loading={a.busy} disabled={!scopes.length} className="justify-self-start">
              Create key
            </Button>
          </form>
        </div>
      )}
      <ErrorText error={a.error} />
    </Section>
  );
}

function Settings({ i }: { i: IntegrationDetail }) {
  const a = useAction();
  const [name, setName] = useState(i.name);
  const [type, setType] = useState(i.integrationType);
  const [attrs, setAttrs] = useState(i.allowedAttributeKeys);
  const [fresh, setFresh] = useState(String(Math.round(i.freshnessSeconds / 60)));
  return (
    <Section title="Settings">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void a.run(() => send(`/developer/integrations/${i.id}`, "PATCH", { name, integrationType: type, allowedAttributeKeys: attrs, freshnessSeconds: Number(fresh) * 60 }));
        }}
      >
        <TextInput label="Name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} />
        <SelectInput
          label="How we check tickets"
          value={type}
          onChange={(e) => setType(e.target.value as IntegrationDetail["integrationType"])}
          options={[
            { value: "TICKET_SYNC", label: "You send us tickets (sync API)" },
            { value: "VERIFICATION_API", label: "We call your verification API" },
            { value: "HYBRID", label: "Your API first, synced tickets as fallback" },
          ]}
        />
        <LinesInput label="Extra ticket attributes we may keep" hint="Keys only (e.g. track, seat_block). Everything else you send is dropped." value={attrs} onChange={setAttrs} placeholder="track" />
        <TextInput
          label="Trust a verified ticket for (minutes) if your API is down"
          type="number"
          min={0}
          max={10080}
          value={fresh}
          onChange={(e) => setFresh(e.target.value)}
          hint="0 = always require a live check. After this, new posters are refused until your API answers."
        />
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" loading={a.busy} disabled={i.status === "REVOKED"}>
            Save settings
          </Button>
          <ErrorText error={a.error} />
        </div>
      </form>
    </Section>
  );
}

function Verification({ i }: { i: IntegrationDetail }) {
  const a = useAction();
  const v = i.verification;
  const [baseUrl, setBaseUrl] = useState(v?.baseUrl ?? "");
  const [verifyPath, setPath] = useState(v?.verifyPath ?? "/tickets/verify");
  const [authType, setAuthType] = useState(v?.authType ?? "bearer");
  const [header, setHeader] = useState(v?.authHeaderName ?? "X-Api-Key");
  const [secret, setSecret] = useState("");
  const [timeout, setTimeoutMs] = useState(String(v?.timeoutMs ?? 4000));
  const [mapping, setMapping] = useState<Record<string, string>>(v?.mapping ?? { status: "status", ticketId: "externalTicketId", eventId: "externalEventId", categoryId: "category.id", categoryName: "category.name", name: "attendee.name", role: "attendee.role", organization: "attendee.organization" });
  const [statusMap, setStatusMap] = useState<string[]>(Object.entries(v?.statusMap ?? {}).map(([k, x]) => `${k}=${x}`));
  return (
    <Section title="Verification endpoint" description="We POST {externalEventId, externalTicketId} to your HTTPS endpoint and read the answer using the paths below. Private and internal addresses are refused, and redirects are not followed.">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void a.run(() =>
            send(`/developer/integrations/${i.id}/verification`, "PUT", {
              baseUrl,
              verifyPath,
              authType,
              authHeaderName: authType === "header" ? header : undefined,
              secret: secret || undefined,
              timeoutMs: Number(timeout),
              retries: 1,
              mapping: Object.fromEntries(Object.entries(mapping).filter(([, x]) => x)),
              statusMap: Object.fromEntries(statusMap.map((l) => l.split("=").map((s) => s.trim())).filter((p) => p.length === 2 && p[0] && p[1])),
            }),
          );
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <TextInput label="Base URL" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://tickets.example.com/api" required error={a.fieldErrors.baseUrl} />
          <TextInput label="Path" value={verifyPath} onChange={(e) => setPath(e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectInput
            label="Authentication"
            value={authType}
            onChange={(e) => setAuthType(e.target.value as "bearer")}
            options={[
              { value: "bearer", label: "Bearer token" },
              { value: "header", label: "Custom header" },
              { value: "none", label: "None (not recommended)" },
            ]}
          />
          {authType === "header" && <TextInput label="Header name" value={header} onChange={(e) => setHeader(e.target.value)} />}
          {authType !== "none" && (
            <TextInput label="Credential" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={v?.hasSecret ? "Stored (leave blank to keep)" : "Token we send to you"} error={a.fieldErrors.secret} />
          )}
          <TextInput label="Timeout (ms)" type="number" min={500} max={10000} value={timeout} onChange={(e) => setTimeoutMs(e.target.value)} />
        </div>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-medium">Where to find each value in your response (dotted paths)</legend>
          {MAPPING_KEYS.map(([k, label]) => (
            <TextInput key={k} label={label} value={mapping[k] ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [k]: e.target.value }))} className="font-mono" />
          ))}
        </fieldset>
        <LinesInput label="Status translations" hint="Your status=ours, e.g. active=VALID, void=REVOKED. Ours: VALID, CHECKED_IN, CANCELLED, REFUNDED, REVOKED, TRANSFERRED." value={statusMap} onChange={setStatusMap} placeholder="active=VALID" />
        <div className="flex items-center gap-3">
          <Button type="submit" loading={a.busy}>
            Save endpoint
          </Button>
          <ErrorText error={a.error} />
        </div>
      </form>
    </Section>
  );
}

function Webhook({ i, deliveries }: { i: IntegrationDetail; deliveries: Parameters<typeof IntegrationManager>[0]["deliveries"] }) {
  const a = useAction();
  const t = useAction();
  const [url, setUrl] = useState(i.webhook.url ?? "");
  const [events, setEvents] = useState<string[]>(i.webhook.events.length ? i.webhook.events : [...EVENTS]);
  const [secret, setSecret] = useState<string | null>(null);
  const [test, setTest] = useState<string | null>(null);
  return (
    <Section title="Webhooks" description="We notify your server about posters and capacity. Each request is signed (PryntKit-Signature) and retried with backoff; retries and replays reuse the same event ID.">
      {secret && <SecretOnce label="Webhook signing secret" value={secret} onDone={() => setSecret(null)} />}
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await a.run(() => send<{ signingSecret: string | null }>(`/developer/integrations/${i.id}/webhook`, "PUT", { url: url || null, events }));
          if (r?.signingSecret) setSecret(r.signingSecret);
        }}
      >
        <TextInput label="Endpoint URL" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://tickets.example.com/webhooks/pryntkit" error={a.fieldErrors.url} hint="HTTPS on a public address. Leave empty to turn webhooks off." />
        <fieldset className="grid gap-1 sm:grid-cols-3">
          <legend className="mb-1 text-sm font-medium">Events</legend>
          {EVENTS.map((ev) => (
            <Label key={ev} className="font-normal">
              <Checkbox checked={events.includes(ev)} onCheckedChange={(v) => setEvents((x) => (v ? [...x, ev] : x.filter((y) => y !== ev)))} />
              <span className="font-mono text-xs">{ev}</span>
            </Label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={a.busy}>
            Save webhook
          </Button>
          {i.webhook.url && (
            <>
              <Button
                type="button"
                variant="secondary"
                loading={t.busy}
                onClick={async () => {
                  const r = await t.run(() => send<{ deliveryStatus: string; lastStatusCode: number | null; lastError: string | null }>(`/developer/integrations/${i.id}/webhook/test`, "POST"));
                  if (r) setTest(r.deliveryStatus === "SUCCEEDED" ? `Delivered (HTTP ${r.lastStatusCode})` : `Failed: ${r.lastError ?? r.lastStatusCode}`);
                }}
              >
                Send test event
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  if (!confirm("Create a new signing secret? Update your server before the next event, or signatures won't match.")) return;
                  const r = await a.run(() => send<{ signingSecret: string }>(`/developer/integrations/${i.id}/webhook/rotate-secret`, "POST"));
                  if (r) setSecret(r.signingSecret);
                }}
              >
                Rotate secret
              </Button>
            </>
          )}
          {test && <span className="text-sm">{test}</span>}
          <ErrorText error={a.error ?? t.error} />
        </div>
      </form>
      <Table
        empty="No deliveries yet."
        head={["When", "Event", "Status", "Attempts", "Last response", ""]}
        rows={deliveries.map((d) => [
          dt.format(new Date(d.createdAt)),
          <span key="e" className="font-mono text-xs">
            {d.eventType}
          </span>,
          d.deliveryStatus.toLowerCase(),
          String(d.attemptCount),
          d.lastError ?? (d.lastStatusCode ? `HTTP ${d.lastStatusCode}` : "—"),
          <Button key="r" size="sm" variant="ghost" onClick={() => void a.run(() => send(`/developer/integrations/${i.id}/webhook/deliveries/${d.id}/replay`, "POST"))}>
            Replay
          </Button>,
        ])}
      />
    </Section>
  );
}

function TestVerification({ i, campaigns }: { i: IntegrationDetail; campaigns: { id: string; name: string }[] }) {
  const a = useAction();
  const [eventId, setEventId] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [result, setResult] = useState<null | { found: boolean; via: string; eligible: boolean; reasonCode?: string; message?: string; ticket?: { categoryName: string | null; categoryId: string | null; status: string; attendee: Record<string, unknown> } }>(null);
  return (
    <Section title="Test ticket verification" description="Runs the real check (your endpoint or synced records) and the campaign's rule, and logs it as a test.">
      <form
        className="grid gap-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          setResult(await a.run(() => send(`/developer/integrations/${i.id}/test-verification`, "POST", { externalEventId: eventId, externalTicketId: ticketId, campaignId: campaignId || undefined }), { refresh: false }));
        }}
      >
        <TextInput label="Event ID" value={eventId} onChange={(e) => setEventId(e.target.value)} required />
        <TextInput label="Ticket ID" value={ticketId} onChange={(e) => setTicketId(e.target.value)} required />
        <SelectInput label="Against campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)} options={[{ value: "", label: "Just look up the ticket" }, ...campaigns.map((c) => ({ value: c.id, label: c.name }))]} />
        <Button type="submit" variant="secondary" loading={a.busy}>
          Test
        </Button>
      </form>
      <ErrorText error={a.error} />
      {result && (
        <div className="grid gap-1 rounded-md bg-surface p-4 text-sm" role="status">
          <p className="font-medium">{result.eligible ? "Eligible" : `Not eligible: ${REASONS[result.reasonCode ?? ""] ?? result.reasonCode}`}</p>
          {result.message && !result.eligible && <p className="text-muted-foreground">{result.message}</p>}
          <p className="text-xs text-muted-foreground">Checked via: {result.via === "provider" ? "your verification API" : result.via === "cache" ? "recent verified record (API unreachable)" : "synchronized tickets"}</p>
          {result.ticket && (
            <p className="text-xs text-muted-foreground">
              {result.ticket.status.toLowerCase()} · {result.ticket.categoryName ?? result.ticket.categoryId ?? "no category"}
              {typeof result.ticket.attendee.name === "string" && ` · ${result.ticket.attendee.name}`}
            </p>
          )}
        </div>
      )}
    </Section>
  );
}
