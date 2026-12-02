import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import { ENV, type Env } from "../config/env.js";

export const PRISMA = Symbol("PRISMA");

@Injectable()
export class PrismaLifecycle implements OnModuleDestroy {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async onModuleDestroy(): Promise<void> {
    await this.prisma.$disconnect();
  }
}

export const prismaProvider = {
  provide: PRISMA,
  inject: [ENV],
  useFactory: (env: Env): PrismaClient => createPrismaClient(env.DATABASE_URL),
};
