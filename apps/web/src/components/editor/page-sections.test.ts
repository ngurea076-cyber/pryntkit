import type { DesignDocument, TemplateField } from "@pryntkit/design-schema";
import { describe, expect, it } from "vitest";
import { pageSections } from "./page-sections";

const doc = {
  pages: [
    { id: "a", elements: [{ id: "t1" }] },
    { id: "b", name: "Inside", elements: [{ id: "t2" }, { id: "t3" }] },
    { id: "c", elements: [{ id: "deco" }] },
  ],
} as unknown as DesignDocument;
const field = (key: string, elementId: string) => ({ key, targets: [{ elementId, property: "text" }] }) as TemplateField;

describe("pageSections", () => {
  it("groups fields by page in page order and skips pages with nothing to fill", () => {
    const s = pageSections(doc, [field("inside2", "t3"), field("cover", "t1"), field("inside1", "t2")]);
    expect(s.map((x) => [x.page, x.name, x.fields.map((f) => f.key)])).toEqual([
      [0, "Page 1", ["cover"]],
      [1, "Inside", ["inside2", "inside1"]],
    ]);
  });
});
