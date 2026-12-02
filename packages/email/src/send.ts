export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Forwarded to the provider so retries never send duplicates. */
  idempotencyKey?: string;
  tags?: Record<string, string>;
}

export interface EmailResult {
  delivered: boolean;
  provider: "resend" | "console";
  id?: string;
}

export class EmailSendError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "EmailSendError";
  }
}

/**
 * Sends a transactional email through Resend.
 * Outside production, a missing RESEND_API_KEY prints the message to the console and reports
 * `delivered: false`. In production a missing key is a configuration error.
 */
export async function sendEmail(message: EmailMessage, env: NodeJS.ProcessEnv = process.env): Promise<EmailResult> {
  const apiKey = env.RESEND_API_KEY;
  const from = env.EMAIL_FROM;

  if (!apiKey) {
    if (env.NODE_ENV === "production") {
      throw new EmailSendError("RESEND_API_KEY is not configured");
    }
    console.info(`\n[email:console - NOT DELIVERED] to=${message.to}\nsubject: ${message.subject}\n${message.text}\n`);
    return { delivered: false, provider: "console" };
  }
  if (!from) throw new EmailSendError("EMAIL_FROM is not configured");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
      tags: message.tags ? Object.entries(message.tags).map(([name, value]) => ({ name, value })) : undefined,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new EmailSendError(`Resend responded ${res.status}: ${body.slice(0, 500)}`, res.status);
  }
  const data = (await res.json()) as { id?: string };
  return { delivered: true, provider: "resend", id: data.id };
}
