import { BullModule } from "@nestjs/bullmq";
import { Global, Module } from "@nestjs/common";
import { QUEUE_NAMES, redisConnectionFromUrl } from "@pryntkit/queue";
import { ENV, type Env } from "../config/env.js";

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        connection: redisConnectionFromUrl(env.REDIS_URL),
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: "exponential", delay: 5_000 },
          removeOnComplete: { age: 60 * 60 * 24, count: 1000 },
          removeOnFail: { age: 60 * 60 * 24 * 14 },
        },
      }),
    }),
    BullModule.registerQueue({ name: QUEUE_NAMES.email }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
