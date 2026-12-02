/**
 * Example ticketing website integrated with PryntKit Studio event posters (Node.js 22+, TypeScript,
 * no dependencies). Run:
 *
 *   PRYNTKIT_API_URL=https://<platform>/api/v1 \
 *   PRYNTKIT_API_KEY=chk_live_... PRYNTKIT_INTEGRATION_ID=... PRYNTKIT_CAMPAIGN_ID=... \
 *   PRYNTKIT_WEBHOOK_SECRET=whsec_... EVENT_ID=EVT-2027-001 \
 *   node --experimental-strip-types server.ts
 *
 * The API key and webhook secret live only in this server's environment. The browser only ever
 * receives a single-use launch URL.
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const env = (name: string, fallback?: string): string => {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Set ${name}`);
  return v;
};
const API = env("PRYNTKIT_API_URL").replace(/\/$/, "");
const API_KEY = env("PRYNTKIT_API_KEY");
const INTEGRATION_ID = env("PRYNTKIT_INTEGRATION_ID");
const CAMPAIGN_ID = env("PRYNTKIT_CAMPAIGN_ID");
const WEBHOOK_SECRET = process.env.PRYNTKIT_WEBHOOK_SECRET ?? "";
const EVENT_ID = env("EVENT_ID", "EVT-2027-001");
const PORT = Number(env("PORT", "4100"));
const PUBLIC_URL = env("PUBLIC_URL", `http://localhost:${PORT}`);

/** Your own ticket database (in memory for the example). */
const tickets = [
  { id: "TKT-82931", category: { id: "cat-vip", name: "VIP" }, attendee: { name: "Jane Doe", role: "CEO", organization: "Example Ltd" }, status: "VALID", version: 1 },
  { id: "TKT-10001", category: { id: "cat-regular", name: "Regular" }, attendee: { name: "John Mwangi", role: "Engineer", organization: "Acme Kenya" }, status: "VALID", version: 1 },
];

async function pryntkit<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<{ status: number; body: T }> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as T };
}

/** Push your tickets to PryntKit (ticket sync). Call after every change; `version` must increase. */
async function syncTickets() {
  const r = await pryntkit<{ data: { externalTicketId: string; result: string }[] }>("POST", `/integrations/${INTEGRATION_ID}/tickets/batch`, {
    tickets: tickets.map((t) => ({
      externalEventId: EVENT_ID,
      externalTicketId: t.id,
      status: t.status,
      categoryId: t.category.id,
      categoryName: t.category.name,
      attendee: t.attendee, // name, role and organization only — never emails, phones or payment data
      version: t.version,
    })),
  });
  console.log("sync:", r.status, JSON.stringify(r.body));
}

/** Verifies `PryntKit-Signature: t=<unix>,v1=<hex>` (HMAC-SHA256 of "<t>.<raw body>"), 5-minute tolerance. */
function verifySignature(raw: string, header: string | undefined): boolean {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => p.split("=", 2)));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1 || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = createHmac("sha256", WEBHOOK_SECRET).update(`${t}.${raw}`).digest();
  const given = Buffer.from(String(parts.v1), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
const processedEvents = new Set<string>(); // use your database in production

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#171a20}li{margin:16px 0;padding:16px;border:1px solid #ddd;border-radius:8px;list-style:none}button{background:#171a20;color:#fff;border:0;border-radius:6px;padding:10px 16px;cursor:pointer}</style></head><body>${body}</body></html>`;

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function readBody(req: IncomingMessage): Promise<string> {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw;
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", PUBLIC_URL);

  if (req.method === "GET" && url.pathname === "/") {
    const items = tickets
      .map(
        (t) => `<li><strong>${escape(t.attendee.name)}</strong> · ${escape(t.category.name)} ticket <code>${escape(t.id)}</code>
<form method="post" action="/tickets/${encodeURIComponent(t.id)}/poster"><button>Create my “I will be attending” poster</button></form></li>`,
      )
      .join("");
    const error = url.searchParams.get("error");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page("My tickets", `<h1>My tickets</h1>${error ? `<p role="alert">${escape(error)}</p>` : ""}<ul>${items}</ul>`));
    return;
  }

  // The attendee clicked "Create my poster": ask PryntKit for a single-use launch link, then redirect.
  const launch = /^\/tickets\/([^/]+)\/poster$/.exec(url.pathname);
  if (req.method === "POST" && launch) {
    // In a real site: check the signed-in user owns this ticket before continuing.
    const ticketId = decodeURIComponent(launch[1]!);
    const r = await pryntkit<{ launchUrl?: string; message?: string; reasonCode?: string }>(
      "POST",
      `/campaigns/${CAMPAIGN_ID}/launch-sessions`,
      { integrationId: INTEGRATION_ID, externalEventId: EVENT_ID, externalTicketId: ticketId, returnUrl: `${PUBLIC_URL}/` },
      // One key per click: a retry of this same request gets the same link back, but a new click needs a
      // new link (launch links work only once).
      `launch-${ticketId}-${randomUUID()}`,
    );
    if (r.status === 201 && r.body.launchUrl) {
      res.writeHead(303, { Location: r.body.launchUrl }).end();
    } else {
      res.writeHead(303, { Location: `/?error=${encodeURIComponent(r.body.message ?? "Poster unavailable for this ticket")}` }).end();
    }
    return;
  }

  // Signed webhooks from PryntKit (poster.finalized, campaign.capacity_low, …).
  if (req.method === "POST" && url.pathname === "/webhooks/pryntkit") {
    const raw = await readBody(req);
    if (!WEBHOOK_SECRET || !verifySignature(raw, req.headers["pryntkit-signature"] as string | undefined)) {
      res.writeHead(400).end("bad signature");
      return;
    }
    const event = JSON.parse(raw) as { id: string; type: string; data: Record<string, unknown> };
    if (!processedEvents.has(event.id)) {
      processedEvents.add(event.id); // retries and replays reuse the id: act once
      console.log("webhook:", event.type, JSON.stringify(event.data));
    }
    res.writeHead(200).end("ok");
    return;
  }

  res.writeHead(404).end("Not found");
}

createServer((req, res) => {
  handle(req, res).catch((e: unknown) => {
    console.error(e);
    res.writeHead(500).end("Server error");
  });
}).listen(PORT, () => {
  console.log(`Ticketing example on ${PUBLIC_URL}`);
  if (process.argv.includes("--sync")) void syncTickets();
});
