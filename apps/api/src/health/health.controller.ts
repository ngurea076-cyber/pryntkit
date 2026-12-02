import { InjectQueue } from "@nestjs/bullmq";
import { Controller, Get, HttpCode, Inject, Module, ServiceUnavailableException } from "@nestjs/common";
import type { PrismaClient } from "@pryntkit/db";
import { QUEUE_NAMES } from "@pryntkit/queue";
import type { Queue } from "bullmq";
import { Public } from "../auth/auth.decorators.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { StorageService } from "../storage/storage.service.js";

type CheckResult = "ok" | "error" | "not_configured";

async function check(fn: () => Promise<unknown>, timeoutMs = 2000): Promise<CheckResult> {
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    return "ok";
  } catch {
    return "error";
  }
}

@Controller("health")
export class HealthController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @InjectQueue(QUEUE_NAMES.email) private readonly emailQueue: Queue,
    private readonly storage: StorageService,
  ) {}

  /** Liveness: process is up. */
  @Public()
  @Get("live")
  live() {
    return { status: "ok" };
  }

  /** Readiness: dependencies reachable. Returns 503 when the database or Redis is down. */
  @Public()
  @Get()
  @HttpCode(200)
  async ready() {
    const [database, redis] = await Promise.all([
      check(() => this.prisma.$queryRaw`SELECT 1`),
      check(() => this.emailQueue.getJobCounts("waiting")),
    ]);
    const storage = this.storage.driver === "s3" ? "ok" : this.storage.driver === "local" ? "local-disk" : "not_configured";
    const body = { status: database === "ok" && redis === "ok" ? "ok" : "degraded", checks: { database, redis, storage } };
    if (body.status !== "ok") throw new ServiceUnavailableException(body);
    return body;
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
