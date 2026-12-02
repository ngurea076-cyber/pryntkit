import { EmailSendError, sendEmail } from "@pryntkit/email";
import { emailJobSchema } from "@pryntkit/queue";
import { type Job, UnrecoverableError } from "bullmq";

/**
 * Delivers one transactional email. The BullMQ job id is used as the provider idempotency key,
 * so retries after a timeout never produce a duplicate email.
 */
export async function processEmailJob(job: Job, deliver: typeof sendEmail = sendEmail) {
  const parsed = emailJobSchema.safeParse(job.data);
  if (!parsed.success) {
    throw new UnrecoverableError(`Invalid email job payload: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  }
  try {
    return await deliver({ ...parsed.data, idempotencyKey: `email-job-${job.id}` });
  } catch (error) {
    // 4xx (except 429) means the request itself is wrong — retrying will not help.
    if (error instanceof EmailSendError && error.status && error.status < 500 && error.status !== 429) {
      throw new UnrecoverableError(error.message);
    }
    throw error;
  }
}
