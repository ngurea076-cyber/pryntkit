import "server-only";

/**
 * Public business details. Configured through environment variables so nothing is invented;
 * anything unset is simply not displayed.
 */
export const site = {
  name: "PryntKit",
  email: process.env.BUSINESS_EMAIL || null,
  phone: process.env.BUSINESS_PHONE || null,
  whatsapp: process.env.BUSINESS_WHATSAPP || null,
  address: process.env.BUSINESS_ADDRESS || null,
  hours: process.env.BUSINESS_HOURS || null,
  /** Date the legal pages were last revised (ISO date). */
  legalUpdated: process.env.LEGAL_LAST_UPDATED || "2026-10-31",
};

export function formatLegalDate(iso: string): string {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "long", timeZone: "Africa/Nairobi" }).format(new Date(iso));
}
