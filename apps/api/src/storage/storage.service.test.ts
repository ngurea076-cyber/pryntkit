import { describe, expect, it } from "vitest";
import { buildObjectKey } from "./storage.service.js";

describe("buildObjectKey", () => {
  it("never lets callers inject path traversal or arbitrary characters", () => {
    const key = buildObjectKey("../../uploads/<script>", "p n.g/../x");
    expect(key).not.toContain("..");
    expect(key).not.toContain("<");
    expect(key).toMatch(/^uploads\/script\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.pngx$/);
  });

  it("omits the extension when none is usable", () => {
    expect(buildObjectKey("exports", "...")).toMatch(/^exports\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}$/);
  });
});
