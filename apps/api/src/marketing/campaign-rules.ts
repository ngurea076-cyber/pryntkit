/**
 * Pure promotion rules (no I/O) so pricing is easy to reason about and test.
 * Promotions never stack: one campaign per order.
 */

export interface CampaignRule {
  id: string;
  code: string | null;
  type: "PERCENT" | "FIXED";
  value: number;
  scope: "ALL" | "TEMPLATES" | "CATEGORIES" | "BUNDLES";
  templateIds: string[];
  categoryIds: string[];
  bundleIds: string[];
  minSubtotalCents: number;
  startsAt: Date;
  endsAt: Date | null;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ENDED";
}

export type PricedItem =
  | { kind: "template"; id: string; categoryId: string; priceCents: number }
  | { kind: "bundle"; id: string; priceCents: number };

export function isLive(c: Pick<CampaignRule, "status" | "startsAt" | "endsAt">, now: Date): boolean {
  return c.status === "ACTIVE" && c.startsAt <= now && (!c.endsAt || c.endsAt > now);
}

export function appliesTo(c: CampaignRule, item: PricedItem): boolean {
  switch (c.scope) {
    case "ALL":
      return true;
    case "TEMPLATES":
      return item.kind === "template" && c.templateIds.includes(item.id);
    case "CATEGORIES":
      return item.kind === "template" && c.categoryIds.includes(item.categoryId);
    case "BUNDLES":
      return item.kind === "bundle" && (c.bundleIds.length === 0 || c.bundleIds.includes(item.id));
  }
}

/**
 * Discount in cents for one item, never more than (price − minimum charge), never negative.
 * `remainingBudgetCents` caps campaigns with a spending budget.
 */
export function discountFor(
  c: CampaignRule,
  item: PricedItem,
  now: Date,
  opts: { minChargeCents: number; remainingBudgetCents?: number | null },
): number {
  if (!isLive(c, now) || !appliesTo(c, item) || item.priceCents < c.minSubtotalCents) return 0;
  const raw = c.type === "PERCENT" ? Math.floor((item.priceCents * Math.min(c.value, 90)) / 100) : c.value;
  const cap = Math.max(0, item.priceCents - opts.minChargeCents);
  let discount = Math.min(raw, cap);
  if (opts.remainingBudgetCents !== undefined && opts.remainingBudgetCents !== null) {
    discount = Math.min(discount, Math.max(0, opts.remainingBudgetCents));
  }
  return Math.max(0, Math.floor(discount));
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

export function describeOffer(c: Pick<CampaignRule, "type" | "value">): string {
  return c.type === "PERCENT" ? `${c.value}% off` : `KSh ${(c.value / 100).toLocaleString("en-KE")} off`;
}
