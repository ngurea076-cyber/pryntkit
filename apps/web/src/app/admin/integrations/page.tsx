import { hasPermission } from "@pryntkit/auth/permissions";
import { Badge } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import type { Metadata } from "next";
import { AdminHeading, dateTime } from "@/components/admin/admin-ui";
import { CapacityGrant, IntegrationAdminActions, KeySuspend } from "@/components/admin/integration-admin-actions";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Integrations & API" };

interface Overview {
  traffic: { byStatus: { statusCode: number; count: number }[]; hourly: { hour: string; requests: number; errors: number }[] };
  verification: { outcome: string; reasonCode: string; count: number }[];
  alerts: { kind: string; detail: string; ipAddress?: string | null; integrationId?: string | null }[];
  rendering: { finalizationsByDay: { day: string; count: number }[]; revisedPosters: number; revisionRenders: number };
  campaignsByMode: { accessMode: string; campaigns: number; finalized: number }[];
  audit: { id: string; action: string; resourceId: string | null; createdAt: string }[];
}

interface IntegrationRow {
  id: string;
  name: string;
  status: string;
  suspendedReason: string | null;
  environment: string;
  integrationType: string;
  rateLimitPerMinute: number;
  owner: { name: string; email: string };
  credentials: { id: string; keyPrefix: string; revokedAt: string | null; expiresAt: string | null; lastUsedAt: string | null }[];
  _count: { tickets: number };
  requests24h: number;
  denied24h: number;
}

export default async function AdminIntegrationsPage({ searchParams }: { searchParams: Promise<{ outcome?: string }> }) {
  const session = await requireStaff("/admin/integrations", { integration: ["read"] });
  const canManage = hasPermission(session.user.role, { integration: ["manage"] });
  const { outcome } = await searchParams;
  const [overview, list, logs, campaigns] = await Promise.all([
    userApi<Overview>("/admin/integrations/overview"),
    userApi<{ data: IntegrationRow[] }>("/admin/integrations"),
    userApi<{ data: { id: string; action: string; outcome: string; reasonCode: string; externalTicketId: string | null; createdAt: string; integration: { name: string } | null }[] }>(
      `/admin/integrations/verification-logs${outcome ? `?outcome=${encodeURIComponent(outcome)}` : "?outcome=DENIED"}`,
    ),
    userApi<{ id: string; name: string; status: string; environment: string; capacity: number; usedCount: number; owner: { email: string }; eligibilityRule: { accessMode: string } | null }[]>("/admin/event-campaigns"),
  ]);
  const total = overview.traffic.byStatus.reduce((s, x) => s + x.count, 0);
  const errors = overview.traffic.byStatus.filter((x) => x.statusCode >= 400).reduce((s, x) => s + x.count, 0);
  const finalized14d = overview.rendering.finalizationsByDay.reduce((s, x) => s + x.count, 0);

  return (
    <div className="grid gap-8">
      <AdminHeading title="Integrations & API" description="Developer integrations, API traffic, ticket verification and event poster consumption." />

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["API requests (24 h)", total.toLocaleString("en-KE")],
          ["Errors (24 h)", errors.toLocaleString("en-KE")],
          ["Posters finalized (14 days)", finalized14d.toLocaleString("en-KE")],
          ["Revision renders (all time)", overview.rendering.revisionRenders.toLocaleString("en-KE")],
        ].map(([label, value]) => (
          <div key={label} className="rounded-md bg-surface p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-2xl font-medium tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      <section className="grid gap-2">
        <h2 className="text-lg font-medium">Abuse alerts</h2>
        {overview.alerts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No alerts in the last hour (thresholds: 20 invalid keys from one address, 50 denied checks for one integration).</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {overview.alerts.map((a, n) => (
              <li key={n} className="rounded-md border border-destructive/40 p-3">
                <span className="font-medium">{a.kind === "invalid_keys" ? "Invalid API keys" : "Denied ticket checks"}</span> · {a.detail}
                {a.ipAddress && ` · from ${a.ipAddress}`}
                {a.integrationId && ` · integration ${list.data.find((i) => i.id === a.integrationId)?.name ?? a.integrationId}`}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-medium">Integrations</h2>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Integration</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead className="text-right">Requests 24 h</TableHead>
                <TableHead className="text-right">Denied 24 h</TableHead>
                <TableHead>Keys</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead>Policy</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    No integrations yet.
                  </TableCell>
                </TableRow>
              )}
              {list.data.map((i) => (
                <TableRow key={i.id}>
                  <TableCell>
                    <div className="font-medium">{i.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {i.environment.toLowerCase()} · {i.integrationType.replaceAll("_", " ").toLowerCase()} · {i._count.tickets} tickets
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{i.owner.email}</TableCell>
                  <TableCell className="text-right tabular-nums">{i.requests24h}</TableCell>
                  <TableCell className="text-right tabular-nums">{i.denied24h}</TableCell>
                  <TableCell>
                    <ul className="grid gap-1">
                      {i.credentials.map((c) => (
                        <li key={c.id} className="flex items-center gap-2 text-xs">
                          <code className="font-mono">{c.keyPrefix}</code>
                          {c.revokedAt ? <span className="text-muted-foreground">revoked</span> : canManage && <KeySuspend credentialId={c.id} />}
                        </li>
                      ))}
                    </ul>
                  </TableCell>
                  <TableCell>
                    <Badge variant={i.status === "ACTIVE" ? "success" : "secondary"}>{i.status.toLowerCase()}</Badge>
                    {i.suspendedReason && <div className="text-xs text-muted-foreground">{i.suspendedReason}</div>}
                  </TableCell>
                  {canManage && (
                    <TableCell>
                      {i.status !== "REVOKED" && <IntegrationAdminActions id={i.id} status={i.status} rateLimit={i.rateLimitPerMinute} />}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-medium">Ticket-based campaigns</h2>
        <div className="flex flex-wrap gap-2">
          {overview.campaignsByMode.map((m) => (
            <Badge key={m.accessMode} variant="secondary">
              {m.accessMode.replaceAll("_", " ").toLowerCase()}: {m.campaigns} campaigns · {m.finalized} posters
            </Badge>
          ))}
        </div>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead>Access</TableHead>
                <TableHead className="text-right">Used / capacity</TableHead>
                {canManage && <TableHead>Complimentary capacity</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.slice(0, 50).map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="font-medium">{c.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.owner.email} · {c.status.toLowerCase()} · {c.environment.toLowerCase()}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{(c.eligibilityRule?.accessMode ?? "PUBLIC").replaceAll("_", " ").toLowerCase()}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {c.usedCount} / {c.capacity}
                  </TableCell>
                  {canManage && (
                    <TableCell>
                      <CapacityGrant campaignId={c.id} />
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-medium">Access decisions</h2>
          <nav className="flex gap-3 text-sm" aria-label="Filter decisions">
            {["DENIED", "ERROR", "ALLOWED"].map((o) => (
              <a key={o} href={`/admin/integrations?outcome=${o}`} aria-current={(outcome ?? "DENIED") === o ? "page" : undefined} className="underline-offset-4 aria-[current=page]:font-medium aria-[current=page]:underline">
                {o.toLowerCase()}
              </a>
            ))}
          </nav>
        </div>
        <div className="flex flex-wrap gap-2">
          {overview.verification.map((v) => (
            <Badge key={`${v.outcome}-${v.reasonCode}`} variant={v.outcome === "ALLOWED" ? "success" : "secondary"}>
              {v.reasonCode}: {v.count}
            </Badge>
          ))}
        </div>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Integration</TableHead>
                <TableHead>Step</TableHead>
                <TableHead>Ticket</TableHead>
                <TableHead>Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.data.slice(0, 100).map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="text-xs">{dateTime.format(new Date(l.createdAt))}</TableCell>
                  <TableCell className="text-xs">{l.integration?.name ?? "—"}</TableCell>
                  <TableCell className="text-xs">{l.action}</TableCell>
                  <TableCell className="font-mono text-xs">{l.externalTicketId ?? "—"}</TableCell>
                  <TableCell className="text-xs">
                    {l.outcome.toLowerCase()} · {l.reasonCode}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-medium">Audit trail</h2>
        <ul className="grid gap-1 text-xs text-muted-foreground">
          {overview.audit.map((a) => (
            <li key={a.id}>
              {dateTime.format(new Date(a.createdAt))} · <span className="font-mono">{a.action}</span> · {a.resourceId}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
