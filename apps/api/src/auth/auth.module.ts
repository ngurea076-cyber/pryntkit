import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { createAuth } from "@pryntkit/auth";
import type { PrismaClient } from "@pryntkit/db";
import { ENV, type Env } from "../config/env.js";
import { PRISMA } from "../prisma/prisma.service.js";
import { AUTH } from "./auth.types.js";
import { OriginGuard } from "./origin.guard.js";
import { PermissionsGuard } from "./permissions.guard.js";
import { SessionGuard } from "./session.guard.js";

@Global()
@Module({
  providers: [
    {
      provide: AUTH,
      inject: [ENV, PRISMA],
      useFactory: (env: Env, prisma: PrismaClient) =>
        createAuth({ prisma, baseURL: env.BETTER_AUTH_URL ?? env.APP_URL, secret: env.BETTER_AUTH_SECRET }),
    },
    // Order matters: CSRF origin check → session resolution → permission check.
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
  exports: [AUTH],
})
export class AuthModule {}
