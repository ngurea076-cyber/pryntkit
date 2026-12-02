import { describe, expect, it } from "vitest";
import { hasPermission, isStaff, parseRoles, serializeRoles, statements } from "./permissions.js";

describe("parseRoles", () => {
  it("defaults to customer for empty or unknown roles", () => {
    expect(parseRoles(null)).toEqual(["customer"]);
    expect(parseRoles("")).toEqual(["customer"]);
    expect(parseRoles("hacker,admin")).toEqual(["customer"]);
  });

  it("parses comma-separated roles and removes duplicates", () => {
    expect(parseRoles("print_operator, support_agent,print_operator")).toEqual(["print_operator", "support_agent"]);
  });

  it("serializes back to the admin-plugin format", () => {
    expect(serializeRoles(["support_agent", "support_agent", "finance_manager"])).toBe("support_agent,finance_manager");
    expect(serializeRoles([])).toBe("customer");
  });
});

describe("hasPermission", () => {
  it("grants super_admin every declared action", () => {
    for (const [resource, actions] of Object.entries(statements)) {
      for (const action of actions) {
        expect(hasPermission("super_admin", { [resource]: [action] })).toBe(true);
      }
    }
  });

  it("denies customers all administrative actions", () => {
    for (const [resource, actions] of Object.entries(statements)) {
      expect(hasPermission("customer", { [resource]: [...actions] })).toBe(false);
    }
  });

  it("restricts staff to their role", () => {
    expect(hasPermission("print_operator", { production: ["operate"] })).toBe(true);
    expect(hasPermission("print_operator", { pricing: ["manage"] })).toBe(false);
    expect(hasPermission("dispatch_officer", { fulfillment: ["verify_pickup"] })).toBe(true);
    expect(hasPermission("dispatch_officer", { payment: ["read"] })).toBe(false);
    expect(hasPermission("support_agent", { support: ["internal_note"] })).toBe(true);
    expect(hasPermission("support_agent", { order: ["refund"] })).toBe(false);
    expect(hasPermission("finance_manager", { order: ["refund"] })).toBe(true);
    expect(hasPermission("template_designer", { role: ["assign"] })).toBe(false);
  });

  it("combines permissions across multiple roles", () => {
    expect(hasPermission("print_operator", { production: ["operate"], support: ["reply"] })).toBe(false);
    expect(hasPermission("print_operator,support_agent", { production: ["operate"], support: ["reply"] })).toBe(true);
  });

  it("requires every requested action, and rejects empty requests", () => {
    expect(hasPermission("print_operator", { printOrder: ["read", "quote"] })).toBe(false);
    expect(hasPermission("super_admin", {})).toBe(false);
  });

  it("ignores unknown roles smuggled into the role column", () => {
    expect(hasPermission("customer,admin", { settings: ["manage"] })).toBe(false);
  });
});

describe("isStaff", () => {
  it("identifies staff roles", () => {
    expect(isStaff("customer")).toBe(false);
    expect(isStaff("customer,support_agent")).toBe(true);
    expect(isStaff(undefined)).toBe(false);
  });
});
