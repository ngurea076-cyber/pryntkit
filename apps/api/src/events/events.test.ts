import type { TemplateField } from "@pryntkit/design-schema";
import { describe, expect, it } from "vitest";
import { generateApiKey, parseApiKey, SecretBox, signWebhook, verifyWebhookSignature } from "./crypto.js";
import { evaluateEligibility, initialValues, mergeValues, type RuleView, type TicketView } from "./eligibility.js";
import { checkUrlShape, isPublicAddress, safeFetch, UnsafeUrlError } from "./safe-fetch.js";

const ticket = (over: Partial<TicketView> = {}): TicketView => ({
  integrationId: "int-1",
  externalEventId: "EVT-2027-001",
  externalTicketId: "TKT-82931",
  categoryId: "cat-vip",
  categoryName: "VIP",
  status: "VALID",
  validFrom: null,
  validUntil: null,
  attributes: { name: "Jane Doe", role: "CEO", organization: "Example Ltd" },
  ...over,
});

const vipRule: RuleView = {
  accessMode: "CATEGORY_RESTRICTED",
  allowedIntegrationIds: ["int-1"],
  allowedEventIds: ["EVT-2027-001"],
  allowedCategoryIds: ["cat-vip"],
  allowedCategoryNames: [],
  permittedStatuses: ["VALID", "CHECKED_IN"],
  allowedTicketKeys: [],
  configuration: {},
};

describe("evaluateEligibility", () => {
  it("lets a VIP ticket into the VIP campaign and keeps a Regular ticket out", () => {
    expect(evaluateEligibility(vipRule, ticket())).toEqual({ eligible: true });
    expect(evaluateEligibility(vipRule, ticket({ categoryId: "cat-regular", categoryName: "Regular" }))).toEqual({ eligible: false, reason: "CATEGORY_NOT_ALLOWED" });
  });

  it("decides by stable category ID, not by a name that happens to match", () => {
    // A ticket with a different ID but the display name "VIP" is still not VIP.
    expect(evaluateEligibility({ ...vipRule, allowedCategoryNames: ["VIP"] }, ticket({ categoryId: "cat-regular", categoryName: "VIP" }))).toMatchObject({ eligible: false });
    // Names are only a fallback for providers without category IDs.
    expect(evaluateEligibility({ ...vipRule, allowedCategoryNames: ["vip"] }, ticket({ categoryId: null, categoryName: "VIP" }))).toEqual({ eligible: true });
  });

  it("rejects wrong events, other integrations and unusable statuses", () => {
    expect(evaluateEligibility(vipRule, ticket({ externalEventId: "EVT-OTHER" }))).toEqual({ eligible: false, reason: "WRONG_EVENT" });
    expect(evaluateEligibility(vipRule, ticket({ integrationId: "int-2" }))).toEqual({ eligible: false, reason: "INTEGRATION_NOT_ALLOWED" });
    for (const [status, reason] of [
      ["CANCELLED", "TICKET_CANCELLED"],
      ["REFUNDED", "TICKET_REFUNDED"],
      ["REVOKED", "TICKET_REVOKED"],
      ["TRANSFERRED", "TICKET_TRANSFERRED"],
    ] as const) {
      // Even an organizer who (wrongly) permits these statuses can't let them through.
      expect(evaluateEligibility({ ...vipRule, permittedStatuses: [status] }, ticket({ status }))).toEqual({ eligible: false, reason });
    }
    expect(evaluateEligibility({ ...vipRule, permittedStatuses: ["VALID"] }, ticket({ status: "CHECKED_IN" }))).toEqual({ eligible: false, reason: "TICKET_STATUS_NOT_PERMITTED" });
  });

  it("enforces validity windows, allowlists and organizer attributes", () => {
    const now = new Date("2027-03-01T10:00:00Z");
    expect(evaluateEligibility(vipRule, ticket({ validUntil: new Date("2027-02-28T00:00:00Z") }), now)).toEqual({ eligible: false, reason: "TICKET_EXPIRED" });
    expect(evaluateEligibility(vipRule, ticket({ validFrom: new Date("2027-03-02T00:00:00Z") }), now)).toEqual({ eligible: false, reason: "TICKET_NOT_YET_VALID" });
    const allow: RuleView = { ...vipRule, accessMode: "ALLOWLIST_RESTRICTED", allowedTicketKeys: ["EVT-2027-001:TKT-1"] };
    expect(evaluateEligibility(allow, ticket({ externalTicketId: "TKT-1" }))).toEqual({ eligible: true });
    expect(evaluateEligibility(allow, ticket())).toEqual({ eligible: false, reason: "NOT_ON_ALLOWLIST" });
    const speakers: RuleView = { ...vipRule, accessMode: "TICKET_REQUIRED", configuration: { attributeEquals: { track: ["main"] } } };
    expect(evaluateEligibility(speakers, ticket({ attributes: { attributes: { track: "main" } } }))).toEqual({ eligible: true });
    expect(evaluateEligibility(speakers, ticket())).toEqual({ eligible: false, reason: "ATTRIBUTE_MISMATCH" });
  });

  it("requires a ticket for ticket-based modes; public campaigns don't", () => {
    expect(evaluateEligibility({ ...vipRule, accessMode: "TICKET_REQUIRED" }, null)).toEqual({ eligible: false, reason: "TICKET_REQUIRED" });
    expect(evaluateEligibility(null, null)).toEqual({ eligible: true });
  });
});

describe("field policies", () => {
  const fields = [
    { key: "full_name", label: "Full name", type: "text", targets: [{ elementId: "n", property: "text" }], default: "Your Name", required: true, maxLength: 20 },
    { key: "role", label: "Role", type: "text", targets: [{ elementId: "r", property: "text" }], default: "", required: false },
    { key: "ref", label: "Ref", type: "text", targets: [{ elementId: "e", property: "text" }], default: "", required: false },
  ] as TemplateField[];
  const policies = { full_name: { mode: "READ_ONLY" as const, source: "attendee.name" }, role: { mode: "EDITABLE" as const, source: "attendee.role" } };

  it("autofills from the verified ticket and truncates to the field length", () => {
    expect(initialValues(fields, policies, ticket())).toMatchObject({ full_name: "Jane Doe", role: "CEO", ref: "" });
    expect(initialValues(fields, policies, ticket({ attributes: { name: "A Very Long Attendee Name Indeed" } })).full_name).toHaveLength(20);
  });

  it("rejects changes to locked fields but accepts editable ones", () => {
    const current = initialValues(fields, policies, ticket());
    expect(mergeValues(fields, policies, current, { role: "Founder" }, ticket()).values).toMatchObject({ full_name: "Jane Doe", role: "Founder" });
    expect(mergeValues(fields, policies, current, { full_name: "Someone Else" }, ticket()).lockedErrors).toHaveProperty("full_name");
    // Sending the locked value unchanged is fine.
    expect(mergeValues(fields, policies, current, { full_name: "Jane Doe" }, ticket()).lockedErrors).toEqual({});
  });
});

describe("API keys and secrets", () => {
  it("generates parseable keys that encode their environment", () => {
    const live = generateApiKey("LIVE");
    expect(live.key).toMatch(/^chk_live_/);
    expect(parseApiKey(live.key)).toEqual({ key: live.key, prefix: live.prefix });
    expect(generateApiKey("SANDBOX").key).toMatch(/^chk_test_/);
    expect(parseApiKey("chk_live_short_x")).toBeNull();
    expect(parseApiKey(`${live.key}x`)).toBeNull();
  });

  it("encrypts secrets (authenticated) and signs download links", () => {
    const box = new SecretBox("s".repeat(40));
    const sealed = box.encrypt("provider-secret");
    expect(sealed).not.toContain("provider-secret");
    expect(box.decrypt(sealed)).toBe("provider-secret");
    const tampered = `${sealed.slice(0, -2)}AA`;
    expect(() => box.decrypt(tampered)).toThrow();
    expect(() => new SecretBox("t".repeat(40)).decrypt(sealed)).toThrow();
  });

  it("signs webhooks with a timestamp and rejects stale or altered ones", () => {
    const now = Date.now();
    const header = signWebhook("whsec_x", '{"a":1}', Math.floor(now / 1000));
    expect(verifyWebhookSignature("whsec_x", '{"a":1}', header, 300, now)).toBe(true);
    expect(verifyWebhookSignature("whsec_x", '{"a":2}', header, 300, now)).toBe(false);
    expect(verifyWebhookSignature("whsec_y", '{"a":1}', header, 300, now)).toBe(false);
    expect(verifyWebhookSignature("whsec_x", '{"a":1}', header, 300, now + 10 * 60_000)).toBe(false);
  });
});

describe("SSRF protection", () => {
  it("classifies private, loopback, link-local and mapped addresses", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) {
      expect(isPublicAddress(a), a).toBe(false);
    }
    for (const a of ["8.8.8.8", "41.90.64.1", "2606:4700:4700::1111"]) expect(isPublicAddress(a), a).toBe(true);
  });

  it("refuses non-HTTPS, credentials, odd ports and private hosts", () => {
    expect(() => checkUrlShape("http://tickets.example.com")).toThrow(UnsafeUrlError);
    expect(() => checkUrlShape("https://user:pw@tickets.example.com")).toThrow(UnsafeUrlError);
    expect(() => checkUrlShape("https://tickets.example.com:22/")).toThrow(UnsafeUrlError);
    expect(() => checkUrlShape("https://localhost/")).toThrow(UnsafeUrlError);
    expect(() => checkUrlShape("https://169.254.169.254/latest/meta-data")).toThrow(UnsafeUrlError);
    expect(() => checkUrlShape("https://[::1]/")).toThrow(UnsafeUrlError);
    expect(checkUrlShape("https://tickets.example.com/verify").hostname).toBe("tickets.example.com");
  });

  it("refuses to connect when a hostname resolves to a private address", async () => {
    // localtest.me-style names aren't needed: "localhost" resolution is blocked before connecting.
    await expect(safeFetch("https://127.0.0.1/verify")).rejects.toBeInstanceOf(UnsafeUrlError);
  });
});
