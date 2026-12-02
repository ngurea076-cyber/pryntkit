/**
 * Campaign usage packages (one use = one finalized poster). Prices are in KES cents.
 * Placeholder prices: confirm with the business before launch.
 */
export const CAPACITY_PACKAGES = {
  starter: { label: "Starter pack", units: 100, priceCents: 150_000 },
  standard: { label: "Standard pack", units: 500, priceCents: 600_000 },
  large: { label: "Large pack", units: 2000, priceCents: 2_000_000 },
} as const;

export type CapacityPackageKey = keyof typeof CAPACITY_PACKAGES;
export const CAPACITY_PACKAGE_KEYS = Object.keys(CAPACITY_PACKAGES) as [CapacityPackageKey, ...CapacityPackageKey[]];

/** Free capacity for sandbox campaigns (posters are watermarked). */
export const SANDBOX_CAPACITY = 50;
