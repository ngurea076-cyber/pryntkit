import { createHmac, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";
import { ENV, type Env } from "../config/env.js";

/** Verifies Paystack's `x-paystack-signature` (HMAC-SHA512 of the raw body with the secret key). */
export function verifyPaystackSignature(rawBody: Buffer, signature: string | undefined, secret: string): boolean {
  if (!signature || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const initializeResponse = z.object({
  status: z.boolean(),
  message: z.string(),
  data: z.object({ authorization_url: z.url(), access_code: z.string(), reference: z.string() }).optional(),
});

export const verifiedTransaction = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  status: z.string(),
  reference: z.string(),
  amount: z.number().int(),
  currency: z.string(),
  channel: z.string().nullish(),
  fees: z.number().int().nullish(),
  paid_at: z.string().nullish(),
  gateway_response: z.string().nullish(),
});
export type VerifiedTransaction = z.infer<typeof verifiedTransaction>;

const verifyResponse = z.object({ status: z.boolean(), message: z.string(), data: verifiedTransaction.optional() });

export class PaystackError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "PaystackError";
  }
}

export interface InitializeInput {
  email: string;
  amountCents: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, string>;
}

/** Thin, typed Paystack REST client. `fetchImpl` is injectable for tests. */
@Injectable()
export class PaystackClient {
  fetchImpl: typeof fetch = (...args) => fetch(...args);

  constructor(@Inject(ENV) private readonly env: Env) {}

  get configured(): boolean {
    return !!this.env.PAYSTACK_SECRET_KEY;
  }

  get secret(): string {
    if (!this.env.PAYSTACK_SECRET_KEY) {
      throw new ServiceUnavailableException("Online payments are not configured yet (PAYSTACK_SECRET_KEY).");
    }
    return this.env.PAYSTACK_SECRET_KEY;
  }

  private async call(path: string, init: RequestInit): Promise<unknown> {
    const res = await this.fetchImpl(`${this.env.PAYSTACK_BASE_URL}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${this.secret}`, "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(15_000),
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const message = (body as { message?: string } | null)?.message ?? `Paystack responded ${res.status}`;
      throw new PaystackError(message, res.status);
    }
    return body;
  }

  /** Paystack amounts are in the currency's subunit (KES cents). */
  async initialize(input: InitializeInput) {
    const body = initializeResponse.parse(
      await this.call("/transaction/initialize", {
        method: "POST",
        body: JSON.stringify({
          email: input.email,
          amount: input.amountCents,
          currency: input.currency,
          reference: input.reference,
          callback_url: input.callbackUrl,
          metadata: input.metadata,
        }),
      }),
    );
    if (!body.status || !body.data) throw new PaystackError(body.message);
    return { authorizationUrl: body.data.authorization_url, accessCode: body.data.access_code };
  }

  async verify(reference: string): Promise<VerifiedTransaction> {
    const body = verifyResponse.parse(
      await this.call(`/transaction/verify/${encodeURIComponent(reference)}`, { method: "GET" }),
    );
    if (!body.status || !body.data) throw new PaystackError(body.message);
    return body.data;
  }
}
