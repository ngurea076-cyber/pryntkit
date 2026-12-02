/**
 * QR content validation and builders. Only safe, well-known payload types are accepted:
 * dangerous URL schemes (javascript:, data:, file:, intent: …) are always rejected.
 */

export const QR_CONTENT_TYPES = ["url", "whatsapp", "email", "phone", "text", "wifi", "location"] as const;
export type QrContentType = (typeof QR_CONTENT_TYPES)[number];

export const QR_MAX_LENGTH = 900;

export type QrValidation = { ok: true; type: QrContentType } | { ok: false; error: string };

const SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

/** Schemes that can execute code, read local data or launch apps without clear intent. */
const BLOCKED_SCHEMES = new Set([
  "javascript", "vbscript", "data", "file", "blob", "about", "intent", "content", "ftp", "sms", "smsto",
  "mms", "market", "itms-services", "chrome", "jar", "ws", "wss",
]);

function isHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".") || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** Classifies QR content and checks it is safe and of an allowed type. */
export function validateQrContent(content: string, allowed: readonly QrContentType[] = QR_CONTENT_TYPES): QrValidation {
  const value = content.trim();
  if (!value) return { ok: false, error: "Enter what the QR code should contain" };
  if (value.length > QR_MAX_LENGTH) return { ok: false, error: `Keep QR content under ${QR_MAX_LENGTH} characters` };
  // Control characters (other than line breaks in plain text) are never valid.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return { ok: false, error: "Remove hidden control characters" };

  let type: QrContentType;
  const scheme = SCHEME.exec(value)?.[1]?.toLowerCase();

  if (scheme === "http" || scheme === "https") {
    const url = isHttpUrl(value);
    if (!url) return { ok: false, error: "Enter a complete web address, e.g. https://example.co.ke" };
    if (url.hostname === "wa.me" || url.hostname === "api.whatsapp.com") type = "whatsapp";
    else if (/^(maps\.google\.|www\.google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/.test(url.hostname + url.pathname)) type = "location";
    else type = "url";
  } else if (scheme === "mailto") {
    if (!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+(\?.*)?$/i.test(value)) return { ok: false, error: "Enter a valid email address" };
    type = "email";
  } else if (scheme === "tel") {
    if (!/^tel:\+?[0-9]{7,15}$/.test(value)) return { ok: false, error: "Enter a valid phone number" };
    type = "phone";
  } else if (scheme === "wifi" && value.startsWith("WIFI:")) {
    if (!/;S:[^;]/.test(value)) return { ok: false, error: "Wi-Fi network name is required" };
    type = "wifi";
  } else if (scheme && (BLOCKED_SCHEMES.has(scheme) || value.slice(scheme.length + 1).startsWith("//"))) {
    // Executable/local schemes and any non-web "scheme://" link are refused.
    return { ok: false, error: `“${scheme}:” links are not allowed in QR codes` };
  } else {
    type = "text";
  }

  if (!allowed.includes(type)) return { ok: false, error: `This QR code accepts: ${allowed.join(", ")}` };
  return { ok: true, type };
}

function digits(phone: string): string {
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  // Kenyan local format 07xx / 01xx → 2547xx / 2541xx
  if (/^0[17]\d{8}$/.test(d)) d = `254${d.slice(1)}`;
  return d;
}

export function buildWhatsAppLink(phone: string, message?: string): string {
  const base = `https://wa.me/${digits(phone)}`;
  return message?.trim() ? `${base}?text=${encodeURIComponent(message.trim())}` : base;
}

export function buildPhoneLink(phone: string): string {
  return `tel:+${digits(phone)}`;
}

export function buildEmailLink(email: string, subject?: string): string {
  return subject?.trim() ? `mailto:${email.trim()}?subject=${encodeURIComponent(subject.trim())}` : `mailto:${email.trim()}`;
}

/** Escapes per the de-facto WIFI: QR format (backslash before \ ; , : "). */
function wifiEscape(value: string): string {
  return value.replace(/([\\;,:"])/g, "\\$1");
}

export function buildWifiPayload(ssid: string, password: string, security: "WPA" | "WEP" | "nopass" = "WPA", hidden = false): string {
  const parts = [`T:${security}`, `S:${wifiEscape(ssid)}`];
  if (security !== "nopass") parts.push(`P:${wifiEscape(password)}`);
  if (hidden) parts.push("H:true");
  return `WIFI:${parts.join(";")};;`;
}
