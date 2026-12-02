import { ForbiddenException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { canUseEventFeatures, CreatorGuard } from "./creator.guard.js";

const ctx = (user?: object) => ({ switchToHttp: () => ({ getRequest: () => ({ auth: user ? { user } : undefined }) }) }) as unknown as ExecutionContext;

describe("CreatorGuard", () => {
  it("allows creators and staff, refuses personal accounts", () => {
    expect(canUseEventFeatures({ accountType: "creator", role: "customer" })).toBe(true);
    expect(canUseEventFeatures({ accountType: "personal", role: "super_admin" })).toBe(true);
    expect(canUseEventFeatures({ accountType: "personal", role: "customer" })).toBe(false);
    expect(canUseEventFeatures({ role: "customer" })).toBe(false);
  });

  it("throws a helpful 403 for personal accounts and defers anonymous requests to the session guard", () => {
    const guard = new CreatorGuard();
    expect(() => guard.canActivate(ctx({ accountType: "personal", role: "customer" }))).toThrow(ForbiddenException);
    expect(guard.canActivate(ctx({ accountType: "creator", role: "customer" }))).toBe(true);
    expect(guard.canActivate(ctx())).toBe(true);
  });
});
