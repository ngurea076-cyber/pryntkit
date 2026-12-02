import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./safe-redirect";

describe("safeRedirectPath", () => {
  it("keeps same-site relative paths", () => {
    expect(safeRedirectPath("/admin/users?page=2#x")).toBe("/admin/users?page=2#x");
  });

  it.each([null, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "admin"])(
    "falls back for %s",
    (value) => {
      expect(safeRedirectPath(value)).toBe("/account");
    },
  );
});
