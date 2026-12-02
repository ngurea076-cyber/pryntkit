import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Secrets for machine-to-machine access. API keys and launch/access tokens are random and stored
 * only as SHA-256 hashes (they have enough entropy that a slow hash adds nothing). Secrets we must
 * read back (the provider credential, the webhook signing secret) are encrypted with AES-256-GCM.
 */

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
function base62(bytes: number): string {
  // Rejection sampling keeps every character equally likely.
  let out = "";
  while (out.length < bytes) {
    for (const b of randomBytes(bytes * 2)) {
      if (b < 248 && out.length < bytes) out += BASE62[b % 62];
    }
  }
  return out;
}

export type KeyEnvironment = "LIVE" | "SANDBOX";

/** `chk_live_<12 chars>_<43 chars>`: the part before the last "_" is the public prefix. */
export function generateApiKey(env: KeyEnvironment): { key: string; prefix: string; hash: string } {
  const prefix = `chk_${env === "LIVE" ? "live" : "test"}_${base62(12)}`;
  const key = `${prefix}_${randomBytes(32).toString("base64url")}`;
  return { key, prefix, hash: sha256(key) };
}

const KEY_PATTERN = /^(chk_(?:live|test)_[0-9A-Za-z]{12})_[A-Za-z0-9_-]{43}$/;

export function parseApiKey(raw: string | undefined): { key: string; prefix: string } | null {
  const m = KEY_PATTERN.exec(raw ?? "");
  return m ? { key: m[0], prefix: m[1]! } : null;
}

/** Single-use or browser tokens (launch links, participation cookies). */
export function generateToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: sha256(token) };
}

export class SecretBox {
  private readonly encKey: Buffer;
  /** Key for secrets stored before the rebrand ("v1." boxes); read-only, never used to encrypt. */
  private readonly legacyEncKey: Buffer;
  private readonly signKey: Buffer;

  constructor(masterSecret: string) {
    const ikm = Buffer.from(masterSecret, "utf8");
    const derive = (info: string) => Buffer.from(hkdfSync("sha256", ikm, Buffer.alloc(0), info, 32));
    this.encKey = derive("pryntkit/integrations/encryption/v2");
    this.legacyEncKey = derive("chapa/integrations/encryption/v1");
    this.signKey = derive("pryntkit/posters/download-links/v2");
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.encKey, iv);
    const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return `v2.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
  }

  decrypt(box: string): string {
    const [v, iv, tag, data] = box.split(".");
    const key = v === "v2" ? this.encKey : v === "v1" ? this.legacyEncKey : null;
    if (!key || !iv || !tag || data === undefined) throw new Error("Unsupported secret format");
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  }

  /** Signature for short-lived poster download links. */
  sign(payload: string): string {
    return createHmac("sha256", this.signKey).update(payload).digest("hex");
  }
}

/** Outgoing webhook signature: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`. */
export function signWebhook(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

/** Reference verifier (what receivers do); used by tests and documented for developers. */
export function verifyWebhookSignature(secret: string, body: string, header: string | undefined, toleranceSeconds = 300, now = Date.now()): boolean {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1 || Math.abs(now / 1000 - t) > toleranceSeconds) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return safeEqualHex(expected, parts.v1);
}
