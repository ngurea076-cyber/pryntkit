/**
 * OpenAPI 3.1 description of the developer (machine-to-machine) API. Served at
 * GET /api/v1/developer/openapi.json and rendered by the developer portal.
 * Keep in step with developer-api.controller.ts (an integration test checks every route is listed).
 */
import { API_SCOPES } from "./api-key.guard.js";
import { REASON_MESSAGES, TICKET_STATUSES } from "./eligibility.js";
import { SANDBOX_EVENT_ID, SANDBOX_FIXTURES } from "./sandbox-fixtures.js";
import { SYNC_EVENTS } from "./tickets.service.js";
import { WEBHOOK_EVENTS } from "./webhooks.service.js";

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object, example?: unknown) => ({ "application/json": { schema, ...(example ? { example } : {}) } });
const error = (description: string) => ({ description, content: json(ref("Error")) });
const idemHeader = {
  name: "Idempotency-Key",
  in: "header",
  required: false,
  description: "Repeat a request safely: the first response is stored and replayed for 24 hours. Reusing a key with a different body returns 422.",
  schema: { type: "string", maxLength: 120 },
};
const campaignParam = { name: "campaignId", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const posterParam = { name: "posterId", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const integrationParam = { name: "id", in: "path", required: true, description: "Your integration ID (must be the key's own integration).", schema: { type: "string", format: "uuid" } };
const scopes = (...s: string[]) => [{ apiKey: s }];
const common = { "401": error("Missing, invalid, expired or revoked API key"), "403": error("Missing scope, suspended integration, or not eligible"), "429": error("Rate limit exceeded (see Retry-After)") };

export const ERROR_CODES: Record<string, string> = {
  INVALID_API_KEY: "The API key is missing, malformed, expired or revoked.",
  INSUFFICIENT_SCOPE: "The key doesn't have the scope this endpoint needs.",
  INTEGRATION_SUSPENDED: "The integration was suspended by the organizer or platform staff.",
  HTTPS_REQUIRED: "Requests must use HTTPS.",
  RATE_LIMITED: "Too many requests. Wait for the number of seconds in Retry-After.",
  CAMPAIGN_NOT_FOUND: "The campaign doesn't exist or isn't connected to this integration.",
  INTEGRATION_MISMATCH: "integrationId in the body isn't the key's integration.",
  NOT_ELIGIBLE: "The ticket can't use this campaign. See reasonCode.",
  PROVIDER_UNAVAILABLE: "Your verification endpoint couldn't be reached and no fresh trusted record exists. Retry later.",
  CAMPAIGN_NOT_ACTIVE: "The campaign is a draft or paused.",
  CAMPAIGN_NOT_STARTED: "The campaign's start time is in the future.",
  CAMPAIGN_EXPIRED: "The campaign has ended; existing posters can still be downloaded.",
  CAPACITY_EXHAUSTED: "No poster uses are left. The organizer can buy more.",
  GROUP_LIMIT_REACHED: "This ticket already has a poster in another campaign of the same event group.",
  ALREADY_FINALIZED: "This poster was already created.",
  RENDER_IN_PROGRESS: "The poster is being rendered. Poll its status.",
  RENDER_FAILED: "Rendering failed. Nothing was consumed; submit again to retry.",
  REVISION_LIMIT_REACHED: "No more revisions are allowed for this poster.",
  NOT_FINALIZED: "The poster hasn't been created yet.",
  LOCKED_FIELD: "A read-only or hidden field was sent with a different value.",
  UNKNOWN_FIELDS: "A value was sent for a field the template doesn't have.",
  INVALID_VALUES: "Values failed validation (see fieldErrors).",
  IDEMPOTENCY_KEY_REUSED: "The Idempotency-Key was used before with a different body.",
  IDEMPOTENCY_IN_PROGRESS: "A request with this Idempotency-Key is still running.",
  TICKET_NOT_FOUND: "No such ticket for this integration (sync it first, or check the IDs).",
  POSTER_NOT_FOUND: "No such poster for this integration.",
  LINK_EXPIRED: "The download link expired; request a new one.",
  TICKET_REVOKED: "Downloads are disabled because the ticket was revoked (organizer policy).",
};

export const OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "PryntKit Event Poster API",
    version: "1.0.0",
    description:
      "Let verified ticket holders create branded event posters. Call this API only from your server: API keys must never reach a browser or a mobile app.",
  },
  servers: [{ url: "/api/v1", description: "This platform" }],
  security: [{ apiKey: [] }],
  tags: [
    { name: "Campaigns" },
    { name: "Ticket sync", description: "Push ticket records and status changes (Method B)." },
    { name: "Verification", description: "Check eligibility and bind a ticket to its poster." },
    { name: "Hosted editor", description: "Open our editor for a verified attendee (Pattern A / Method C)." },
    { name: "Headless posters", description: "Render posters without our UI (Pattern B)." },
    { name: "Webhooks" },
  ],
  paths: {
    "/campaigns": {
      get: { tags: ["Campaigns"], summary: "List campaigns connected to this integration", security: scopes("campaigns:read"), responses: { "200": { description: "Campaigns", content: json({ type: "object", properties: { data: { type: "array", items: ref("CampaignSummary") } } }) }, ...common } },
    },
    "/campaigns/{campaignId}": {
      get: { tags: ["Campaigns"], summary: "Campaign details and editable fields", security: scopes("campaigns:read"), parameters: [campaignParam], responses: { "200": { description: "Campaign", content: json(ref("Campaign")) }, "404": error("CAMPAIGN_NOT_FOUND"), ...common } },
    },
    "/integrations/{id}/tickets/batch": {
      post: {
        tags: ["Ticket sync"],
        summary: "Create or update up to 500 tickets",
        security: scopes("tickets:sync"),
        parameters: [integrationParam],
        requestBody: { required: true, content: json({ type: "object", required: ["tickets"], properties: { tickets: { type: "array", maxItems: 500, items: ref("TicketRecord") } } }) },
        responses: { "200": { description: "Per-ticket result", content: json({ type: "object", properties: { data: { type: "array", items: ref("SyncResult") } } }) }, ...common },
      },
    },
    "/integrations/{id}/tickets/{externalTicketId}": {
      put: {
        tags: ["Ticket sync"],
        summary: "Create or update one ticket",
        description: "Replay-safe: a record whose version is not newer than the stored one is ignored (result \"stale\").",
        security: scopes("tickets:sync"),
        parameters: [integrationParam, { name: "externalTicketId", in: "path", required: true, schema: { type: "string" } }],
        requestBody: { required: true, content: json(ref("TicketRecordBody")) },
        responses: { "200": { description: "Result", content: json(ref("SyncResult")) }, ...common },
      },
    },
    "/integrations/{id}/tickets/{externalTicketId}/revoke": {
      post: {
        tags: ["Ticket sync"],
        summary: "Revoke, cancel or refund a ticket",
        description: "The ticket immediately stops qualifying for new posters. Posters already created follow the organizer's retention policy and are never deleted.",
        security: scopes("tickets:sync"),
        parameters: [integrationParam, { name: "externalTicketId", in: "path", required: true, schema: { type: "string" } }],
        requestBody: { required: true, content: json({ type: "object", required: ["externalEventId"], properties: { externalEventId: { type: "string" }, reason: { enum: ["REVOKED", "CANCELLED", "REFUNDED"] }, version: { type: "integer" } } }) },
        responses: { "200": { description: "Result", content: json(ref("SyncResult")) }, "404": error("TICKET_NOT_FOUND"), ...common },
      },
    },
    "/campaigns/{campaignId}/tickets/verify": {
      post: {
        tags: ["Verification"],
        summary: "Check whether a ticket may use a campaign (read-only)",
        security: scopes("tickets:verify"),
        parameters: [campaignParam],
        requestBody: { required: true, content: json(ref("TicketRef")) },
        responses: { "200": { description: "Decision (never includes attendee details)", content: json(ref("VerifyResult")) }, "503": error("PROVIDER_UNAVAILABLE"), ...common },
      },
    },
    "/campaigns/{campaignId}/tickets/authorize": {
      post: {
        tags: ["Verification"],
        summary: "Verify and bind the ticket to its poster",
        description: "Returns the same posterId for the same ticket every time. Use before a headless flow when you need the posterId up front.",
        security: scopes("tickets:verify"),
        parameters: [campaignParam, idemHeader],
        requestBody: { required: true, content: json(ref("TicketRef")) },
        responses: { "200": { description: "Authorized", content: json(ref("AuthorizeResult")) }, "409": error("Campaign closed or capacity exhausted"), "503": error("PROVIDER_UNAVAILABLE"), ...common },
      },
    },
    "/campaigns/{campaignId}/launch-sessions": {
      post: {
        tags: ["Hosted editor"],
        summary: "Get a single-use link that opens the hosted editor",
        description: "Redirect the attendee's browser to launchUrl within expiresIn seconds. The link works once and carries no API credentials.",
        security: scopes("posters:generate"),
        parameters: [campaignParam, idemHeader],
        requestBody: { required: true, content: json(ref("LaunchRequest"), { integrationId: "…", externalEventId: "EVT-2027-001", externalTicketId: "TKT-82931", returnUrl: "https://tickets.example.com/my-tickets" }) },
        responses: {
          "201": { description: "Launch link", content: json(ref("LaunchResult"), { authorized: true, launchUrl: "https://platform.example.com/launch/…", expiresIn: 300, existingPoster: false }) },
          "409": error("Campaign closed or capacity exhausted"),
          "503": error("PROVIDER_UNAVAILABLE"),
          ...common,
        },
      },
    },
    "/campaigns/{campaignId}/posters": {
      post: {
        tags: ["Headless posters"],
        summary: "Submit a poster for rendering",
        description: "Responds 202 while rendering; poll GET /posters/{posterId}. A submission is not a finalization: one campaign use is consumed only when rendering succeeds, once per ticket. If the ticket already has a poster, 200 is returned with existingPoster=true and nothing is re-rendered.",
        security: scopes("posters:generate"),
        parameters: [campaignParam, idemHeader],
        requestBody: { required: true, content: json(ref("PosterRequest")) },
        responses: { "200": { description: "Existing poster", content: json(ref("Poster")) }, "202": { description: "Rendering", content: json(ref("Poster")) }, "409": error("Closed, exhausted or group limit"), "422": error("LOCKED_FIELD / INVALID_VALUES"), "503": error("PROVIDER_UNAVAILABLE"), ...common },
      },
    },
    "/campaigns/{campaignId}/posters/{posterId}": {
      get: { tags: ["Headless posters"], summary: "Poster status", security: scopes("posters:read"), parameters: [campaignParam, posterParam], responses: { "200": { description: "Poster", content: json(ref("Poster")) }, "404": error("POSTER_NOT_FOUND"), ...common } },
    },
    "/campaigns/{campaignId}/posters/{posterId}/download": {
      get: {
        tags: ["Headless posters"],
        summary: "Short-lived download link (PNG)",
        description: "Downloads never consume campaign capacity. The link expires after expiresIn seconds.",
        security: scopes("posters:read"),
        parameters: [campaignParam, posterParam],
        responses: { "200": { description: "Link", content: json({ type: "object", properties: { url: { type: "string" }, expiresIn: { type: "integer" } } }) }, "409": error("NOT_FINALIZED"), ...common },
      },
    },
    "/campaigns/{campaignId}/posters/{posterId}/revision": {
      post: {
        tags: ["Headless posters"],
        summary: "Re-render a finalized poster with new values",
        description: "Allowed up to the campaign's revision limit. Never consumes capacity.",
        security: scopes("posters:generate"),
        parameters: [campaignParam, posterParam, idemHeader],
        requestBody: { required: true, content: json({ type: "object", properties: { values: { type: "object", additionalProperties: true } } }) },
        responses: { "200": { description: "Poster", content: json(ref("Poster")) }, "409": error("REVISION_LIMIT_REACHED / NOT_FINALIZED"), ...common },
      },
    },
    "/webhooks/deliveries": {
      get: { tags: ["Webhooks"], summary: "Recent webhook deliveries", security: scopes("webhooks:manage"), responses: { "200": { description: "Deliveries" }, ...common } },
    },
    "/webhooks/deliveries/{id}/replay": {
      post: { tags: ["Webhooks"], summary: "Send a delivery again (same event id)", security: scopes("webhooks:manage"), parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "202": { description: "Queued" }, ...common } },
    },
  },
  webhooks: Object.fromEntries(
    WEBHOOK_EVENTS.map((e) => [
      e,
      {
        post: {
          summary: e,
          description: "Signed with your webhook secret. Verify PryntKit-Signature, then de-duplicate by the event id (retries and replays reuse it).",
          parameters: [
            { name: "PryntKit-Signature", in: "header", required: true, schema: { type: "string" }, description: "t=<unix seconds>,v1=<hex HMAC-SHA256 of \"<t>.<raw body>\">" },
            { name: "PryntKit-Event-Id", in: "header", required: true, schema: { type: "string", format: "uuid" } },
            { name: "PryntKit-Event-Type", in: "header", required: true, schema: { type: "string" } },
          ],
          requestBody: { content: json(ref("WebhookEvent")) },
          responses: { "2XX": { description: "Acknowledged. Anything else is retried with backoff (up to 6 attempts)." } },
        },
      },
    ]),
  ),
  components: {
    securitySchemes: {
      apiKey: { type: "http", scheme: "bearer", bearerFormat: "chk_live_… / chk_test_…", description: `Server-side API key. Scopes: ${API_SCOPES.join(", ")}.` },
    },
    schemas: {
      Error: {
        type: "object",
        properties: {
          statusCode: { type: "integer" },
          code: { type: "string", enum: Object.keys(ERROR_CODES) },
          message: { type: "string" },
          reasonCode: { type: "string", enum: Object.keys(REASON_MESSAGES) },
          fieldErrors: { type: "object", additionalProperties: { type: "string" } },
        },
      },
      TicketRef: {
        type: "object",
        required: ["externalEventId", "externalTicketId"],
        properties: { integrationId: { type: "string", format: "uuid" }, externalEventId: { type: "string", maxLength: 120 }, externalTicketId: { type: "string", maxLength: 120 } },
      },
      LaunchRequest: { allOf: [ref("TicketRef"), { type: "object", properties: { returnUrl: { type: "string", format: "uri" } } }] },
      LaunchResult: { type: "object", properties: { authorized: { type: "boolean" }, launchUrl: { type: "string" }, expiresIn: { type: "integer" }, existingPoster: { type: "boolean" }, posterId: { type: "string", format: "uuid" } } },
      PosterRequest: { allOf: [ref("TicketRef"), { type: "object", properties: { values: { type: "object", additionalProperties: true, description: "Values for EDITABLE/REQUIRED fields only, keyed by field key." } } }] },
      Poster: {
        type: "object",
        properties: {
          posterId: { type: "string", format: "uuid" },
          campaignId: { type: "string", format: "uuid" },
          status: { enum: ["pending", "rendering", "finalized", "failed"] },
          finalized: { type: "boolean" },
          finalizedAt: { type: ["string", "null"], format: "date-time" },
          renderCount: { type: "integer" },
          revisionsLeft: { type: "integer" },
          existingPoster: { type: "boolean" },
          error: { type: ["object", "null"], properties: { code: { type: "string" } } },
        },
      },
      VerifyResult: {
        type: "object",
        properties: {
          eligible: { type: "boolean" },
          reasonCode: { type: "string" },
          message: { type: "string" },
          existingPoster: { type: "boolean" },
          posterId: { type: ["string", "null"] },
          ticket: { type: "object", properties: { categoryId: { type: ["string", "null"] }, categoryName: { type: ["string", "null"] }, status: { enum: TICKET_STATUSES } } },
        },
      },
      AuthorizeResult: { type: "object", properties: { authorized: { type: "boolean" }, posterId: { type: "string" }, existingPoster: { type: "boolean" }, autofill: { type: "object", additionalProperties: { type: "string" } } } },
      TicketRecordBody: {
        type: "object",
        required: ["externalEventId", "status", "version"],
        properties: {
          externalEventId: { type: "string" },
          event: { enum: SYNC_EVENTS },
          status: { enum: TICKET_STATUSES },
          categoryId: { type: "string", description: "Stable category ID (preferred for eligibility)." },
          categoryName: { type: "string", description: "Display name." },
          attendee: { type: "object", properties: { name: { type: "string" }, role: { type: "string" }, organization: { type: "string" } }, description: "Only these three are stored. Do not send emails, phone numbers or payment data." },
          attributes: { type: "object", additionalProperties: { type: "string" }, description: "Only keys the organizer allowed are kept." },
          validFrom: { type: "string", format: "date-time" },
          validUntil: { type: "string", format: "date-time" },
          version: { type: "integer", description: "Monotonic per ticket, e.g. your row version or a Unix-millisecond timestamp." },
          transferredTo: { type: "object", properties: { externalTicketId: { type: "string" }, attendee: { type: "object" } } },
        },
      },
      TicketRecord: { allOf: [ref("TicketRecordBody"), { type: "object", required: ["externalTicketId"], properties: { externalTicketId: { type: "string" } } }] },
      SyncResult: { type: "object", properties: { externalTicketId: { type: "string" }, result: { enum: ["created", "updated", "stale"] }, status: { enum: TICKET_STATUSES } } },
      CampaignSummary: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, status: { type: "string" }, accessMode: { type: "string" }, remaining: { type: "integer" } } },
      Campaign: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          accessMode: { enum: ["PUBLIC", "TICKET_REQUIRED", "CATEGORY_RESTRICTED", "ALLOWLIST_RESTRICTED"] },
          acceptingPosters: { type: "boolean" },
          remaining: { type: "integer" },
          fields: { type: "array", items: { type: "object", properties: { key: { type: "string" }, label: { type: "string" }, type: { type: "string" }, mode: { enum: ["EDITABLE", "READ_ONLY", "REQUIRED"] }, autofilledFrom: { type: ["string", "null"] } } } },
        },
      },
      WebhookEvent: { type: "object", properties: { id: { type: "string", format: "uuid" }, type: { enum: WEBHOOK_EVENTS }, createdAt: { type: "string", format: "date-time" }, data: { type: "object" } } },
    },
  },
  "x-error-codes": ERROR_CODES,
  "x-reason-codes": REASON_MESSAGES,
  "x-sandbox": { eventId: SANDBOX_EVENT_ID, fixtures: SANDBOX_FIXTURES.map((f) => ({ purpose: f.purpose, externalEventId: f.externalEventId, externalTicketId: f.externalTicketId, status: f.status, categoryId: f.categoryId, categoryName: f.categoryName })) },
} as const;
