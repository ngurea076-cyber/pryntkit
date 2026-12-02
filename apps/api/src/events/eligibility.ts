import { defaultValues, type FieldValues, type TemplateField } from "@pryntkit/design-schema";
import { z } from "zod";

/**
 * Pure rules for ticket eligibility and ticket-driven field autofill. No I/O: every decision the
 * API makes about "may this ticket use this campaign" goes through `evaluateEligibility`.
 */

export const TICKET_STATUSES = ["VALID", "CHECKED_IN", "CANCELLED", "REFUNDED", "REVOKED", "TRANSFERRED"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
/** Statuses an organizer may permit. Cancelled, refunded, revoked and transferred tickets never qualify. */
export const PERMITTABLE_STATUSES = ["VALID", "CHECKED_IN"] as const;

export const ACCESS_MODES = ["PUBLIC", "TICKET_REQUIRED", "CATEGORY_RESTRICTED", "ALLOWLIST_RESTRICTED"] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];

export interface TicketView {
  integrationId: string;
  externalEventId: string;
  externalTicketId: string;
  categoryId: string | null;
  categoryName: string | null;
  status: TicketStatus;
  validFrom: Date | null;
  validUntil: Date | null;
  attributes: TicketAttributes;
}

export interface TicketAttributes {
  name?: string;
  role?: string;
  organization?: string;
  attributes?: Record<string, string>;
}

export const ruleConfiguration = z.object({
  /** Ticket attributes (organizer-defined) that must equal one of the listed values. */
  attributeEquals: z.record(z.string().regex(/^[A-Za-z0-9_]{1,40}$/), z.array(z.string().max(200)).min(1).max(50)).optional(),
});

export interface RuleView {
  accessMode: AccessMode;
  allowedIntegrationIds: string[];
  allowedEventIds: string[];
  allowedCategoryIds: string[];
  allowedCategoryNames: string[];
  permittedStatuses: string[];
  allowedTicketKeys: string[];
  configuration: unknown;
}

export const REASON_MESSAGES = {
  TICKET_REQUIRED: "This campaign is only for verified ticket holders.",
  TICKET_NOT_FOUND: "We couldn't verify this ticket.",
  WRONG_EVENT: "This ticket is for a different event.",
  TICKET_CANCELLED: "This ticket was cancelled.",
  TICKET_REFUNDED: "This ticket was refunded.",
  TICKET_REVOKED: "This ticket was revoked.",
  TICKET_TRANSFERRED: "This ticket was transferred to someone else.",
  TICKET_STATUS_NOT_PERMITTED: "This ticket's status doesn't allow a poster.",
  TICKET_NOT_YET_VALID: "This ticket isn't valid yet.",
  TICKET_EXPIRED: "This ticket has expired.",
  CATEGORY_NOT_ALLOWED: "This ticket type can't use this poster.",
  NOT_ON_ALLOWLIST: "This ticket isn't on the list for this poster.",
  ATTRIBUTE_MISMATCH: "This ticket doesn't meet the requirements for this poster.",
  INTEGRATION_NOT_ALLOWED: "This integration isn't connected to this campaign.",
} as const;
export type ReasonCode = keyof typeof REASON_MESSAGES;

export type Eligibility = { eligible: true } | { eligible: false; reason: ReasonCode };

const NEVER_ELIGIBLE: Partial<Record<TicketStatus, ReasonCode>> = {
  CANCELLED: "TICKET_CANCELLED",
  REFUNDED: "TICKET_REFUNDED",
  REVOKED: "TICKET_REVOKED",
  TRANSFERRED: "TICKET_TRANSFERRED",
};

export const ticketKey = (eventId: string, ticketId: string) => `${eventId}:${ticketId}`;

/**
 * Decides whether a verified ticket may personalise a campaign. Only trusted data reaches here:
 * `ticket` comes from a synchronized record or the provider's own response, never from the browser.
 */
export function evaluateEligibility(rule: RuleView | null, ticket: TicketView | null, now = new Date()): Eligibility {
  const mode = rule?.accessMode ?? "PUBLIC";
  if (mode === "PUBLIC" && !ticket) return { eligible: true };
  if (!ticket) return { eligible: false, reason: mode === "PUBLIC" ? "TICKET_NOT_FOUND" : "TICKET_REQUIRED" };
  if (rule && rule.allowedIntegrationIds.length > 0 && !rule.allowedIntegrationIds.includes(ticket.integrationId)) {
    return { eligible: false, reason: "INTEGRATION_NOT_ALLOWED" };
  }
  if (rule && rule.allowedEventIds.length > 0 && !rule.allowedEventIds.includes(ticket.externalEventId)) {
    return { eligible: false, reason: "WRONG_EVENT" };
  }
  const hard = NEVER_ELIGIBLE[ticket.status];
  if (hard) return { eligible: false, reason: hard };
  const permitted: readonly string[] = rule?.permittedStatuses.length ? rule.permittedStatuses : PERMITTABLE_STATUSES;
  if (!permitted.includes(ticket.status)) return { eligible: false, reason: "TICKET_STATUS_NOT_PERMITTED" };
  if (ticket.validFrom && ticket.validFrom > now) return { eligible: false, reason: "TICKET_NOT_YET_VALID" };
  if (ticket.validUntil && ticket.validUntil < now) return { eligible: false, reason: "TICKET_EXPIRED" };

  if (mode === "CATEGORY_RESTRICTED") {
    // Stable IDs decide when the ticket has one; names are only a fallback for providers without IDs.
    const ok = ticket.categoryId
      ? rule!.allowedCategoryIds.includes(ticket.categoryId)
      : !!ticket.categoryName && rule!.allowedCategoryNames.some((n) => n.trim().toLowerCase() === ticket.categoryName!.trim().toLowerCase());
    if (!ok) return { eligible: false, reason: "CATEGORY_NOT_ALLOWED" };
  }
  if (mode === "ALLOWLIST_RESTRICTED" && !rule!.allowedTicketKeys.includes(ticketKey(ticket.externalEventId, ticket.externalTicketId))) {
    return { eligible: false, reason: "NOT_ON_ALLOWLIST" };
  }
  const config = ruleConfiguration.safeParse(rule?.configuration ?? {});
  for (const [key, allowed] of Object.entries(config.success ? (config.data.attributeEquals ?? {}) : {})) {
    const value = ticket.attributes.attributes?.[key];
    if (value === undefined || !allowed.includes(value)) return { eligible: false, reason: "ATTRIBUTE_MISMATCH" };
  }
  return { eligible: true };
}

// ── Field policies & autofill ─────────────────────────────────────

export const FIELD_MODES = ["EDITABLE", "READ_ONLY", "HIDDEN", "REQUIRED"] as const;
export type FieldMode = (typeof FIELD_MODES)[number];

/**
 * Ticket data a template field may be filled from. Ticket IDs, contact details and payment data
 * are deliberately not offered. The event reference is available but never used unless chosen.
 */
export const TICKET_SOURCES = {
  "attendee.name": "Attendee name",
  "attendee.role": "Attendee role / title",
  "attendee.organization": "Attendee organization",
  "ticket.categoryName": "Ticket category",
  "ticket.externalEventId": "Event reference",
} as const;

const sourcePattern = /^(attendee\.(name|role|organization)|ticket\.(categoryName|externalEventId)|attribute\.[A-Za-z0-9_]{1,40})$/;

export const fieldPolicy = z.object({
  mode: z.enum(FIELD_MODES),
  source: z.string().regex(sourcePattern, "Unknown ticket field").optional(),
});
export const fieldPolicies = z.record(z.string().regex(/^[a-z][a-z0-9_]{0,40}$/), fieldPolicy);
export type FieldPolicies = z.infer<typeof fieldPolicies>;

export function parsePolicies(raw: unknown): FieldPolicies {
  const parsed = fieldPolicies.safeParse(raw ?? {});
  return parsed.success ? parsed.data : {};
}

export function sourceValue(source: string, ticket: TicketView | null): string {
  if (!ticket) return "";
  switch (source) {
    case "attendee.name":
      return ticket.attributes.name ?? "";
    case "attendee.role":
      return ticket.attributes.role ?? "";
    case "attendee.organization":
      return ticket.attributes.organization ?? "";
    case "ticket.categoryName":
      return ticket.categoryName ?? "";
    case "ticket.externalEventId":
      return ticket.externalEventId;
    default:
      return source.startsWith("attribute.") ? (ticket.attributes.attributes?.[source.slice(10)] ?? "") : "";
  }
}

/** Fields as the attendee sees them: hidden ones removed, required ones marked, locked ones flagged. */
export function attendeeFields(fields: TemplateField[], policies: FieldPolicies): (TemplateField & { locked: boolean })[] {
  return fields
    .filter((f) => policies[f.key]?.mode !== "HIDDEN")
    .map((f) => {
      const mode = policies[f.key]?.mode ?? "EDITABLE";
      return { ...f, required: f.required || mode === "REQUIRED", locked: mode === "READ_ONLY" };
    });
}

/** Fields with organizer "Required" applied, for validation. */
export function effectiveFields(fields: TemplateField[], policies: FieldPolicies): TemplateField[] {
  return fields.map((f) => (policies[f.key]?.mode === "REQUIRED" ? { ...f, required: true } : f));
}

const isLocked = (mode: FieldMode | undefined) => mode === "READ_ONLY" || mode === "HIDDEN";

function filled(field: TemplateField, value: string): string {
  return field.maxLength && (field.type === "text" || field.type === "multiline") ? value.slice(0, field.maxLength) : value;
}

/** The value a locked field always has: the ticket's value when mapped and present, otherwise the template default. */
function lockedValue(field: TemplateField, policies: FieldPolicies, ticket: TicketView | null): string {
  const source = policies[field.key]?.source;
  const v = source ? sourceValue(source, ticket).trim() : "";
  return v ? filled(field, v) : field.default;
}

/** Starting values for a new participation: template defaults, then ticket autofill. */
export function initialValues(fields: TemplateField[], policies: FieldPolicies, ticket: TicketView | null): FieldValues {
  const values = defaultValues(fields);
  for (const f of fields) {
    const p = policies[f.key];
    if (!p?.source) continue;
    const v = sourceValue(p.source, ticket).trim();
    if (v) values[f.key] = filled(f, v);
    else if (isLocked(p.mode)) values[f.key] = f.default;
  }
  return values;
}

/**
 * Merges attendee input over the saved values. Locked fields (read-only or hidden) keep their
 * ticket/default value; trying to change one is reported, never silently accepted.
 */
export function mergeValues(
  fields: TemplateField[],
  policies: FieldPolicies,
  current: FieldValues,
  incoming: Record<string, unknown>,
  ticket: TicketView | null,
): { values: Record<string, unknown>; lockedErrors: Record<string, string> } {
  const values: Record<string, unknown> = { ...current };
  const lockedErrors: Record<string, string> = {};
  for (const f of fields) {
    const mode = policies[f.key]?.mode;
    if (isLocked(mode)) {
      const locked = lockedValue(f, policies, ticket);
      if (f.key in incoming && incoming[f.key] !== locked) lockedErrors[f.key] = "This field is set by the organizer and can't be changed";
      values[f.key] = locked;
    } else if (f.key in incoming) {
      values[f.key] = incoming[f.key];
    }
  }
  return { values, lockedErrors };
}
