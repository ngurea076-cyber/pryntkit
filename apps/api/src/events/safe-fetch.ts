import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";

/**
 * Outbound HTTP for organizer-supplied URLs (ticket verification endpoints, webhook receivers).
 * Defends against SSRF:
 *  - HTTPS only, standard ports only, no credentials in the URL;
 *  - the host is resolved once and every address must be public (no loopback, private, link-local,
 *    carrier-grade NAT, multicast, reserved or IPv4-mapped private ranges);
 *  - the connection is pinned to the checked address, so DNS rebinding can't swap it afterwards;
 *  - redirects are never followed; responses are size- and time-limited.
 * `allowPrivateNetwork` exists for local development and tests only (refused in production).
 */

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(net, prefix, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) {
    const lower = address.toLowerCase();
    // IPv4-mapped / -compatible addresses are judged by their IPv4 part.
    const mapped = /^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPublicAddress(mapped[1]!);
    return !blocked.check(lower, "ipv6");
  }
  return false;
}

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

export class OutboundError extends Error {
  constructor(
    message: string,
    readonly kind: "timeout" | "network" | "too_large" | "redirect",
  ) {
    super(message);
    this.name = "OutboundError";
  }
}

export interface SafeFetchOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
  allowPrivateNetwork?: boolean;
}

export interface SafeResponse {
  status: number;
  body: string;
}

/** Validates the URL's shape (no network). Used when organizers save a URL. */
export function checkUrlShape(raw: string, allowPrivateNetwork = false): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("Enter a full URL, starting with https://");
  }
  const insecureOk = allowPrivateNetwork && url.protocol === "http:";
  if (url.protocol !== "https:" && !insecureOk) throw new UnsafeUrlError("Only https:// URLs are allowed");
  if (url.username || url.password) throw new UnsafeUrlError("URLs can't contain a username or password");
  if (url.port && !allowPrivateNetwork && !["443", "8443"].includes(url.port)) throw new UnsafeUrlError("Use port 443 or 8443");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!allowPrivateNetwork) {
    if (isIP(host) && !isPublicAddress(host)) throw new UnsafeUrlError("That address is on a private network");
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
      throw new UnsafeUrlError("That address is on a private network");
    }
  }
  return url;
}

async function resolvePublic(host: string, allowPrivateNetwork: boolean): Promise<{ address: string; family: 4 | 6 }> {
  const literal = isIP(host);
  const records = literal ? [{ address: host, family: literal as 4 | 6 }] : ((await lookup(host, { all: true, verbatim: true })) as { address: string; family: 4 | 6 }[]);
  if (records.length === 0) throw new OutboundError(`Couldn't resolve ${host}`, "network");
  if (!allowPrivateNetwork && records.some((r) => !isPublicAddress(r.address))) {
    throw new UnsafeUrlError("That address is on a private network");
  }
  return records[0]!;
}

export async function safeFetch(rawUrl: string, opts: SafeFetchOptions = {}): Promise<SafeResponse> {
  const allowPrivate = opts.allowPrivateNetwork === true;
  const url = checkUrlShape(rawUrl, allowPrivate);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const timeoutMs = Math.min(opts.timeoutMs ?? 5000, 15_000);
  const maxBytes = opts.maxBytes ?? 64 * 1024;

  let pinned: { address: string; family: 4 | 6 };
  try {
    pinned = await resolvePublic(host, allowPrivate);
  } catch (e) {
    if (e instanceof UnsafeUrlError || e instanceof OutboundError) throw e;
    throw new OutboundError(`Couldn't resolve ${host}`, "network");
  }

  const transport = url.protocol === "https:" ? https : http;
  return new Promise<SafeResponse>((resolve, reject) => {
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: host,
        port: url.port || (url.protocol === "https:" ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: opts.method ?? "GET",
        headers: { "User-Agent": "PryntKit-Integrations/1.0", ...(opts.body ? { "Content-Type": "application/json" } : {}), ...opts.headers },
        // Connect to the address we checked, whatever DNS says now; TLS still verifies the hostname.
        lookup: (_h, _o, cb) => (cb as (e: null, a: string, f: number) => void)(null, pinned.address, pinned.family),
        servername: isIP(host) ? undefined : host,
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          reject(new OutboundError("Redirects are not followed", "redirect"));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) {
            req.destroy();
            reject(new OutboundError("Response too large", "too_large"));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", (e) => reject(new OutboundError(e.message, "network")));
      },
    );
    const deadline = setTimeout(() => req.destroy(new OutboundError("Timed out", "timeout")), timeoutMs);
    req.on("timeout", () => req.destroy(new OutboundError("Timed out", "timeout")));
    req.on("error", (e) => reject(e instanceof OutboundError ? e : new OutboundError(e.message, "network")));
    req.on("close", () => clearTimeout(deadline));
    if (opts.body) req.write(opts.body);
    req.end();
  });
}
