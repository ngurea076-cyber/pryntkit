import "reflect-metadata";
import { Controller, Get, Module, Post } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureApp } from "../app.factory.js";
import { ENV } from "../config/env.js";
import { CurrentUser, Public, RequirePermissions, SkipOriginCheck } from "./auth.decorators.js";
import { AUTH, type RequestUser } from "./auth.types.js";
import { OriginGuard } from "./origin.guard.js";
import { PermissionsGuard } from "./permissions.guard.js";
import { SessionGuard } from "./session.guard.js";

const APP_URL = "https://pryntkit.test";

/** Stub Better Auth: the cookie value selects the user (or no session). */
const users: Record<string, Partial<RequestUser>> = {
  customer: { id: "u-customer", role: "customer", banned: false },
  operator: { id: "u-operator", role: "print_operator", banned: false },
  admin: { id: "u-admin", role: "super_admin", banned: false },
  banned: { id: "u-banned", role: "super_admin", banned: true },
};
const fakeAuth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const key = /pryntkit\.session_token=(\w+)/.exec(headers.get("cookie") ?? "")?.[1];
      const user = key ? users[key] : undefined;
      return user ? { user, session: { id: `s-${key}` } } : null;
    },
  },
};

@Controller("t")
class TestController {
  @Public()
  @Get("public")
  publicRoute() {
    return { ok: true };
  }

  @Get("private")
  privateRoute(@CurrentUser() user: RequestUser) {
    return { id: user.id };
  }

  @Get("pricing")
  @RequirePermissions({ pricing: ["manage"] })
  pricing() {
    return { ok: true };
  }

  @Post("mutate")
  mutate() {
    return { ok: true };
  }

  @Public()
  @SkipOriginCheck()
  @Post("webhook")
  webhook() {
    return { ok: true };
  }
}

@Module({
  controllers: [TestController],
  providers: [
    { provide: ENV, useValue: { APP_URL } },
    { provide: AUTH, useValue: fakeAuth },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
class TestModule {}

describe("auth guards", () => {
  let app: NestExpressApplication;
  const as = (who: string) => `pryntkit.session_token=${who}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
    app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false }));
    await app.init();
  });
  afterAll(async () => app.close());

  it("allows anonymous access to public routes", async () => {
    await request(app.getHttpServer()).get("/api/v1/t/public").expect(200);
  });

  it("rejects anonymous access to private routes", async () => {
    await request(app.getHttpServer()).get("/api/v1/t/private").expect(401);
  });

  it("resolves the session user", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/t/private").set("Cookie", as("customer")).expect(200);
    expect(res.body).toEqual({ id: "u-customer" });
  });

  it("treats banned users as unauthenticated", async () => {
    await request(app.getHttpServer()).get("/api/v1/t/private").set("Cookie", as("banned")).expect(401);
  });

  it("enforces role permissions", async () => {
    await request(app.getHttpServer()).get("/api/v1/t/pricing").set("Cookie", as("customer")).expect(403);
    await request(app.getHttpServer()).get("/api/v1/t/pricing").set("Cookie", as("operator")).expect(403);
    await request(app.getHttpServer()).get("/api/v1/t/pricing").set("Cookie", as("admin")).expect(200);
  });

  it("rejects state-changing requests without a matching Origin (CSRF)", async () => {
    await request(app.getHttpServer()).post("/api/v1/t/mutate").set("Cookie", as("customer")).expect(403);
    await request(app.getHttpServer())
      .post("/api/v1/t/mutate")
      .set("Cookie", as("customer"))
      .set("Origin", "https://evil.example")
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/v1/t/mutate")
      .set("Cookie", as("customer"))
      .set("Origin", APP_URL)
      .expect(201);
  });

  it("lets signed server-to-server endpoints opt out of the Origin check", async () => {
    await request(app.getHttpServer()).post("/api/v1/t/webhook").expect(201);
  });
});
