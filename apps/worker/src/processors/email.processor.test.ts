import { EmailSendError } from "@pryntkit/email";
import { type Job, UnrecoverableError } from "bullmq";
import { describe, expect, it, vi } from "vitest";
import { processEmailJob } from "./email.processor.js";

const job = (data: unknown, id = "42") => ({ id, data }) as unknown as Job;
const valid = { to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

describe("processEmailJob", () => {
  it("sends with the job id as idempotency key", async () => {
    const deliver = vi.fn().mockResolvedValue({ delivered: true, provider: "resend", id: "x" });
    await processEmailJob(job(valid), deliver);
    expect(deliver).toHaveBeenCalledWith({ ...valid, idempotencyKey: "email-job-42" });
  });

  it("fails permanently on invalid payloads", async () => {
    await expect(processEmailJob(job({ to: "nope" }), vi.fn())).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it("does not retry provider client errors but retries server errors and rate limits", async () => {
    await expect(
      processEmailJob(job(valid), vi.fn().mockRejectedValue(new EmailSendError("bad", 422))),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    for (const status of [429, 503]) {
      const error = await processEmailJob(job(valid), vi.fn().mockRejectedValue(new EmailSendError("x", status))).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(EmailSendError);
    }
  });
});
