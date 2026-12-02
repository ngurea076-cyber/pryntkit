/**
 * Public business details. Configured through Vite env vars so nothing is invented;
 * anything unset is simply not displayed.
 */
const env = import.meta.env;

export const site = {
  name: "PryntKit",
  email: env.VITE_BUSINESS_EMAIL || null,
  phone: env.VITE_BUSINESS_PHONE || null,
  whatsapp: env.VITE_BUSINESS_WHATSAPP || null,
  address: env.VITE_BUSINESS_ADDRESS || null,
  hours: env.VITE_BUSINESS_HOURS || null,
  /** Date the legal pages were last revised (ISO date). */
  legalUpdated: env.VITE_LEGAL_LAST_UPDATED || "2026-10-31",
};

export function formatLegalDate(iso: string): string {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "long", timeZone: "Africa/Nairobi" }).format(new Date(iso));
}
