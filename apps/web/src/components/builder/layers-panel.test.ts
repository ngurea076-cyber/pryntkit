import type { DesignElement } from "@pryntkit/design-schema";
import { describe, expect, it } from "vitest";
import { layerRows } from "./layers-panel";

const el = (id: string, groupId?: string) => ({ id, type: "rect", x: 0, y: 0, width: 1, height: 1, fill: "#000000", groupId }) as DesignElement;

describe("layerRows", () => {
  it("lists layers top first and folds each group into one row at its topmost member", () => {
    const rows = layerRows([el("a"), el("b", "group-1"), el("c"), el("d", "group-1"), el("e")]);
    expect(rows.map((r) => (r.kind === "group" ? `${r.groupId}[${r.members.map((m) => m.el.id).join(",")}]` : r.el.id))).toEqual([
      "e",
      "group-1[d,b]",
      "c",
      "a",
    ]);
  });
});
