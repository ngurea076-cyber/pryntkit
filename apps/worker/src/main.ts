import { QUEUE_NAMES, redisConnectionFromUrl } from "@pryntkit/queue";
import { Worker } from "bullmq";
import { processEmailJob } from "./processors/email.processor.js";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
const connection = redisConnectionFromUrl(redisUrl);

const workers = [
  new Worker(QUEUE_NAMES.email, (job) => processEmailJob(job), { connection, concurrency: 5 }),
];

for (const worker of workers) {
  worker.on("failed", (job, error) => {
    console.error(`[worker:${worker.name}] job ${job?.id} failed (attempt ${job?.attemptsMade}):`, error.message);
  });
  worker.on("error", (error) => console.error(`[worker:${worker.name}]`, error.message));
}
console.info(`[worker] started: ${workers.map((w) => w.name).join(", ")}`);

async function shutdown(signal: string): Promise<void> {
  console.info(`[worker] ${signal} received, finishing active jobs...`);
  await Promise.allSettled(workers.map((w) => w.close()));
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
