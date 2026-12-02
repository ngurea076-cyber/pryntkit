import { describe, expect, it } from "vitest";
import { escapeHtml, verificationEmail } from "./templates.js";

describe("email templates", () => {
  it("escapes user-controlled values in HTML but keeps the plain-text URL intact", () => {
    const { html, text } = verificationEmail('<script>alert("x")</script>', "https://example.com/v?t=1&a=2");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("https://example.com/v?t=1&amp;a=2");
    expect(text).toContain("https://example.com/v?t=1&a=2");
  });

  it("escapes all HTML special characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});
