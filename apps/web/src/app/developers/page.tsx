import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Developer API — Event posters for ticketing platforms",
  description: "Let verified ticket holders create branded “I will be attending” posters from your ticketing website. API keys, ticket sync, hosted editor, headless rendering and signed webhooks.",
  alternates: { canonical: "/developers" },
};

const API_URL = process.env.API_URL ?? "http://localhost:4000";

interface Spec {
  "x-error-codes": Record<string, string>;
  "x-reason-codes": Record<string, string>;
  "x-sandbox": { eventId: string; fixtures: { purpose: string; externalEventId: string; externalTicketId: string; status: string; categoryId: string; categoryName: string }[] };
}

async function spec(): Promise<Spec | null> {
  try {
    const res = await fetch(`${API_URL}/api/v1/developer/openapi.json`, { next: { revalidate: 300 } });
    return res.ok ? ((await res.json()) as Spec) : null;
  } catch {
    return null;
  }
}

function Code({ children, lang }: { children: string; lang?: string }) {
  return (
    <pre className="overflow-x-auto rounded-md bg-ink p-4 text-xs leading-relaxed text-ink-foreground" data-lang={lang}>
      <code>{children.trim()}</code>
    </pre>
  );
}

function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="scroll-mt-24 border-t pt-8 text-xl font-medium">
      {children}
    </h2>
  );
}

const TOC = [
  ["overview", "Overview"],
  ["authentication", "Authentication"],
  ["setup", "Integration setup"],
  ["verification", "Ticket verification"],
  ["sync", "Ticket synchronization"],
  ["hosted", "Hosted editor"],
  ["headless", "Headless rendering"],
  ["webhooks", "Webhooks"],
  ["errors", "Errors"],
  ["limits", "Rate limits & idempotency"],
  ["sandbox", "Sandbox & test tickets"],
  ["examples", "Examples"],
] as const;

export default async function DevelopersPage() {
  const s = await spec();
  return (
    <article className="grid max-w-3xl gap-6 text-[15px] leading-relaxed [&_p]:text-muted-foreground">
      <header className="grid gap-2">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Developer API · v1</p>
        <h1 className="text-[32px] font-medium leading-tight">Event posters for your ticketing platform</h1>
        <p>Let verified ticket holders create branded “I will be attending” posters. Ticket checks happen on our servers; your API key never leaves yours.</p>
      </header>

      <nav aria-label="On this page" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {TOC.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="underline underline-offset-4">
            {label}
          </a>
        ))}
      </nav>

      <H2 id="overview">Overview</H2>
      <p>An organizer creates a campaign (for example “VIP — I Will Be Attending”) from one of our templates and connects your integration to it. There are two ways to give attendees posters:</p>
      <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
        <li>
          <strong className="text-foreground">Hosted editor:</strong> your server requests a single-use launch link and redirects the attendee. They see their verified name filled in, add a photo and download the poster.
        </li>
        <li>
          <strong className="text-foreground">Headless:</strong> your server submits values and receives a rendered PNG through a short-lived download link.
        </li>
      </ul>
      <p>Both paths apply the same rules. The ticket must be verified from a trusted source (your synchronized records or your verification endpoint), match the campaign&apos;s event and categories, and be in a valid state. A ticket gets <strong className="text-foreground">one poster per campaign</strong>. The first successful render uses one campaign use. Downloads, retries after failures and allowed revisions are free.</p>

      <H2 id="authentication">Authentication</H2>
      <p>
        Create an integration in{" "}
        <Link href="/dashboard/integrations" className="underline">
          Dashboard → Integrations
        </Link>
        . You get an API key (<code>chk_live_…</code> or <code>chk_test_…</code> for sandbox). It&apos;s shown once and we store only a hash. Send it as a bearer token, over HTTPS, from your server only:
      </p>
      <Code lang="http">{`
GET /api/v1/campaigns
Authorization: Bearer chk_live_XXXXXXXXXXXX_YYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY
`}</Code>
      <p>Keys carry scopes: <code>campaigns:read</code>, <code>tickets:verify</code>, <code>tickets:sync</code>, <code>posters:generate</code>, <code>posters:read</code>, <code>webhooks:manage</code>. A key only reaches its own organizer&apos;s campaigns, in its own environment, and only campaigns that list its integration. Rotate keys from the dashboard (optionally with a grace period). A revoked key fails immediately.</p>
      <p>
        <strong className="text-foreground">Never</strong> put a key in browser JavaScript, a mobile app or a public repository. Attendees&apos; browsers must only ever see the launch URL.
      </p>

      <H2 id="setup">Integration setup</H2>
      <ol className="grid list-decimal gap-1 pl-5 text-muted-foreground">
        <li>Create a sandbox integration and store its key in your server&apos;s environment.</li>
        <li>Choose how we check tickets: you push tickets to us (sync), we call your verification endpoint, or both.</li>
        <li>Create a campaign. Under <em>Ticket access</em>, tick your integration, add your event ID, and pick categories (by stable category ID), an allowlist, or any valid ticket.</li>
        <li>Under <em>Fields &amp; autofill</em>, map ticket data (name, role, organization, category) to template fields and choose read-only, editable, required or hidden.</li>
        <li>Optionally add a webhook endpoint and store its signing secret.</li>
        <li>Test with the sandbox tickets, then repeat with a live integration and campaign.</li>
      </ol>

      <H2 id="verification">Ticket verification</H2>
      <p>Check a ticket without creating anything:</p>
      <Code lang="http">{`
POST /api/v1/campaigns/{campaignId}/tickets/verify
{ "externalEventId": "EVT-2027-001", "externalTicketId": "TKT-82931" }

200 { "eligible": true, "existingPoster": false, "ticket": { "categoryId": "cat-vip", "categoryName": "VIP", "status": "VALID" } }
200 { "eligible": false, "reasonCode": "CATEGORY_NOT_ALLOWED", "message": "This ticket type can't use this poster.", "existingPoster": false }
`}</Code>
      <p>What you send is only a reference. We never trust a category, name or status from the request: we look the ticket up in your synchronized records or ask your verification endpoint. Rejections never include attendee details.</p>
      <p>
        <strong className="text-foreground">Verification endpoint (Method A).</strong> We <code>POST {"{ externalEventId, externalTicketId }"}</code> to your HTTPS URL with your credential (bearer token or custom header), then read status, category and attendee fields from dotted paths you configure. Return 404 for unknown tickets. Only public HTTPS addresses are allowed, redirects are not followed, and responses are size- and time-limited. If your endpoint is down, we use a recently verified record (within the window you set). Otherwise new posters are refused with <code>503 PROVIDER_UNAVAILABLE</code>. We fail closed.
      </p>
      {s && (
        <div className="grid gap-1">
          <p className="text-sm font-medium text-foreground">Reason codes</p>
          <dl className="grid gap-1 text-sm sm:grid-cols-[220px_1fr]">
            {Object.entries(s["x-reason-codes"]).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-mono text-xs">{k}</dt>
                <dd className="text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <H2 id="sync">Ticket synchronization (Method B)</H2>
      <p>Push each ticket when it is created or changes. <code>version</code> must increase with every change (a row version, or <code>updated_at</code> in milliseconds). Older or repeated versions are ignored, so retries and out-of-order deliveries are safe.</p>
      <Code lang="http">{`
PUT /api/v1/integrations/{integrationId}/tickets/TKT-82931
{
  "externalEventId": "EVT-2027-001",
  "event": "ticket.updated",
  "status": "VALID",
  "categoryId": "cat-vip",
  "categoryName": "VIP",
  "attendee": { "name": "Jane Doe", "role": "CEO", "organization": "Example Ltd" },
  "version": 1730563200000
}
`}</Code>
      <p>
        Batch up to 500 with <code>POST …/tickets/batch</code>. Events: <code>ticket.created</code>, <code>ticket.updated</code>, <code>ticket.category_changed</code>, <code>ticket.cancelled</code>, <code>ticket.refunded</code>, <code>ticket.revoked</code> and <code>ticket.transferred</code>. A transfer can include <code>transferredTo.externalTicketId</code> for the new holder&apos;s ticket. To revoke quickly, call <code>POST …/tickets/{"{id}"}/revoke</code>. We store only name, role, organization, category, status, validity dates and the extra attributes the organizer allowed. Don&apos;t send emails, phone numbers or payment data.
      </p>

      <H2 id="hosted">Hosted editor (Pattern A)</H2>
      <p>When the attendee clicks “Create my poster” on your site, your server asks for a launch link and redirects to it:</p>
      <Code lang="http">{`
POST /api/v1/campaigns/{campaignId}/launch-sessions
Authorization: Bearer <server-side key>
Idempotency-Key: launch-82931
{ "integrationId": "…", "externalEventId": "EVT-2027-001", "externalTicketId": "TKT-82931", "returnUrl": "https://tickets.example.com/my-tickets" }

201 { "authorized": true, "launchUrl": "https://…/launch/SHORT_LIVED_TOKEN", "expiresIn": 300, "existingPoster": false, "posterId": "…" }
`}</Code>
      <p>Use a new Idempotency-Key for each click: a repeated key returns the same link, and a link works only once. The link works once, for 5 minutes, and carries no credentials. Opening it sets a private cookie for that attendee&apos;s poster only. Asking again for the same ticket always returns the same poster. If one already exists, the attendee can download it again without using capacity.</p>

      <H2 id="headless">Headless rendering (Pattern B)</H2>
      <Code lang="http">{`
POST /api/v1/campaigns/{campaignId}/posters
Idempotency-Key: poster-TKT-82931
{ "externalEventId": "EVT-2027-001", "externalTicketId": "TKT-82931", "values": { "role": "Keynote Speaker" } }

202 { "posterId": "…", "status": "rendering", … }          ← submitted, not finalized yet
GET  /api/v1/campaigns/{campaignId}/posters/{posterId}       → { "status": "finalized", "renderCount": 1, … }
GET  /api/v1/campaigns/{campaignId}/posters/{posterId}/download → { "url": "https://…", "expiresIn": 300 }
POST /api/v1/campaigns/{campaignId}/posters/{posterId}/revision { "values": { … } }
`}</Code>
      <p>
        Send values only for editable fields (see <code>GET /campaigns/{"{campaignId}"}</code>). Changing a read-only or hidden field returns <code>422 LOCKED_FIELD</code>. A failed render (<code>status: failed</code>) uses nothing. Submit again to retry. You can also wait for the <code>poster.finalized</code> webhook instead of polling.
      </p>

      <H2 id="webhooks">Webhooks</H2>
      <p>
        Events: <code>poster.finalized</code>, <code>poster.render_failed</code>, <code>campaign.capacity_low</code>, <code>campaign.capacity_exhausted</code>, <code>campaign.expired</code> and <code>campaign.capacity_upgraded</code>. Each request has <code>PryntKit-Event-Id</code>, <code>PryntKit-Event-Type</code> and <code>PryntKit-Signature: t=&lt;unix&gt;,v1=&lt;hex&gt;</code>. The signature is the HMAC-SHA256 of <code>&lt;t&gt;.&lt;raw body&gt;</code> with your signing secret. Reject signatures older than 5 minutes. Reply 2xx quickly. Anything else is retried after 30 s, 2 min, 10 min, 1 h and 6 h. Retries and replays reuse the same event ID, so record processed IDs and ignore repeats. Delivery logs and a replay button are in your dashboard, and through <code>GET /webhooks/deliveries</code> and <code>POST /webhooks/deliveries/{"{id}"}/replay</code>.
      </p>
      <Code lang="ts">{`
import { createHmac, timingSafeEqual } from "node:crypto";
function verify(raw: string, header: string, secret: string) {
  const p = Object.fromEntries(header.split(",").map((x) => x.split("=", 2)));
  if (Math.abs(Date.now() / 1000 - Number(p.t)) > 300) return false;
  const expected = createHmac("sha256", secret).update(\`\${p.t}.\${raw}\`).digest();
  const given = Buffer.from(p.v1 ?? "", "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
`}</Code>

      <H2 id="errors">Errors</H2>
      <p>
        Errors are JSON: <code>{"{ statusCode, code, message }"}</code>, plus <code>reasonCode</code> for eligibility and <code>fieldErrors</code> for values.
      </p>
      {s && (
        <dl className="grid gap-1 text-sm sm:grid-cols-[240px_1fr]">
          {Object.entries(s["x-error-codes"]).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-xs">{k}</dt>
              <dd className="text-muted-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <H2 id="limits">Rate limits &amp; idempotency</H2>
      <p>
        Each key may make 120 requests per minute by default. The limit is per integration, and platform staff can change it. Over the limit you get <code>429 RATE_LIMITED</code> with <code>Retry-After</code>. Repeated invalid keys from one address are also slowed down.
      </p>
      <p>
        Send <code>Idempotency-Key</code> on POST requests. Repeating a request with the same key and body returns the original response (header <code>Idempotent-Replayed: true</code>). The same key with a different body returns <code>422</code>. Even without a key, the same ticket never creates a second poster or uses capacity twice.
      </p>

      <H2 id="sandbox">Sandbox &amp; test tickets</H2>
      <p>Sandbox integrations (<code>chk_test_</code> keys) only reach sandbox campaigns. These come with free test capacity, and their posters are watermarked “SANDBOX”. In a sandbox integration, click <em>Load test tickets</em> to add these fixtures:</p>
      {s && (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Ticket</th>
                <th className="px-3 py-2 font-medium">Event</th>
                <th className="px-3 py-2 font-medium">Category</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Use it to test</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {s["x-sandbox"].fixtures.map((f) => (
                <tr key={f.externalTicketId}>
                  <td className="px-3 py-2 font-mono text-xs">{f.externalTicketId}</td>
                  <td className="px-3 py-2 font-mono text-xs">{f.externalEventId}</td>
                  <td className="px-3 py-2 font-mono text-xs">{f.categoryId}</td>
                  <td className="px-3 py-2 text-xs">{f.status}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{f.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <H2 id="examples">Examples</H2>
      <p>Complete, server-side examples are in the repository:</p>
      <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
        <li>
          <code>examples/node-ticketing</code>: a dependency-free Node.js / TypeScript ticketing site with sync, launch and verified webhooks. Our end-to-end tests run it.
        </li>
        <li>
          <code>examples/laravel</code>: a Laravel client service, poster controller, queued ticket sync job and webhook controller.
        </li>
      </ul>
      <Code lang="php">{`
// Laravel: "Create my poster"
$url = PryntKitPosters::fromConfig()->launchUrl($campaignId, $ticket->event->external_id, $ticket->code, route('tickets.show', $ticket));
return redirect()->away($url);
`}</Code>
      <p>
        Full endpoint details are in the{" "}
        <Link href="/developers/reference" className="underline">
          API reference
        </Link>
        . Import the{" "}
        <a href="/api/v1/developer/openapi.json" className="underline">
          OpenAPI file
        </a>{" "}
        into Postman, Insomnia or your code generator.
      </p>
    </article>
  );
}
