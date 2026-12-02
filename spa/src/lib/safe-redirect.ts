/** Only allow same-site relative paths (no protocol-relative "//host"); otherwise fall back. */
export function safeRedirectPath(next: string | undefined, fallback = "/dashboard"): string {
  if (typeof next === "string" && next.startsWith("/") && !next.startsWith("//")) {
    return next;
  }
  return fallback;
}
