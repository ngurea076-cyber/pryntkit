import { describe, expect, it } from "vitest";
import { emailVerificationRequired } from "./server.js";

describe("emailVerificationRequired", () => {
  it("is required unless explicitly disabled", () => {
    expect(emailVerificationRequired({})).toBe(true);
    expect(emailVerificationRequired({ AUTH_REQUIRE_EMAIL_VERIFICATION: "true" })).toBe(true);
    expect(emailVerificationRequired({ AUTH_REQUIRE_EMAIL_VERIFICATION: "0" })).toBe(true);
    expect(emailVerificationRequired({ AUTH_REQUIRE_EMAIL_VERIFICATION: "false" })).toBe(false);
  });
});
