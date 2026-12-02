import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

/**
 * Granular permission statements. Each key is a resource; the array lists allowed actions.
 * `user` and `session` come from the Better Auth admin plugin and gate its built-in endpoints.
 * Shared by Next.js (UI gating), NestJS (authoritative enforcement) and Better Auth itself.
 */
export const statements = {
  ...defaultStatements,
  template: ["read", "create", "update", "publish", "archive", "delete", "import"],
  category: ["manage"],
  bundle: ["read", "manage"],
  customer: ["read", "export"],
  role: ["assign"],
  segment: ["read", "manage"],
  order: ["read", "refund"],
  payment: ["read", "reconcile"],
  entitlement: ["read", "grant", "revoke"],
  printOrder: ["read", "update", "quote", "assign", "cancel"],
  printCatalog: ["read", "manage"],
  pricing: ["read", "manage"],
  production: ["read", "operate", "qc", "schedule"],
  fulfillment: ["read", "dispatch", "verify_pickup"],
  cost: ["read", "manage"],
  campaign: ["read", "manage"],
  /** Developer integrations, ticket access and event poster campaigns (platform oversight). */
  integration: ["read", "manage"],
  notification: ["manage"],
  ai: ["read", "manage"],
  bulkJob: ["read", "manage"],
  review: ["read", "moderate"],
  support: ["read", "reply", "assign", "manage", "internal_note"],
  analytics: ["read"],
  audit: ["read"],
  settings: ["manage"],
} as const;

export const ac = createAccessControl(statements);

type Statements = typeof statements;
export type Resource = keyof Statements;
export type Action<R extends Resource> = Statements[R][number];
export type PermissionRequest = { [R in Resource]?: Action<R>[] };

/** Every action on every resource. Built from `statements` so new resources are included automatically. */
const allPermissions = Object.fromEntries(
  Object.entries(statements).map(([resource, actions]) => [resource, [...actions]]),
) as { [R in Resource]: Action<R>[] };

export const ROLE_NAMES = [
  "super_admin",
  "template_designer",
  "print_manager",
  "print_operator",
  "finance_manager",
  "dispatch_officer",
  "support_agent",
  "marketing_manager",
  "customer",
] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const STAFF_ROLES = ROLE_NAMES.filter((r): r is Exclude<RoleName, "customer"> => r !== "customer");

export const ROLE_LABELS: Record<RoleName, string> = {
  super_admin: "Super Admin",
  template_designer: "Template Designer",
  print_manager: "Print Manager",
  print_operator: "Print Operator",
  finance_manager: "Finance Manager",
  dispatch_officer: "Dispatch Officer",
  support_agent: "Support Agent",
  marketing_manager: "Marketing Manager",
  customer: "Customer",
};

export const roles = {
  super_admin: ac.newRole(allPermissions),

  template_designer: ac.newRole({
    template: ["read", "create", "update", "publish", "archive", "import"],
    category: ["manage"],
    bundle: ["read"],
    analytics: ["read"],
  }),

  print_manager: ac.newRole({
    printOrder: ["read", "update", "quote", "assign", "cancel"],
    printCatalog: ["read", "manage"],
    pricing: ["read", "manage"],
    production: ["read", "operate", "qc", "schedule"],
    fulfillment: ["read", "dispatch", "verify_pickup"],
    cost: ["read", "manage"],
    bulkJob: ["read"],
    customer: ["read"],
    analytics: ["read"],
  }),

  print_operator: ac.newRole({
    printOrder: ["read", "update"],
    printCatalog: ["read"],
    production: ["read", "operate", "qc"],
  }),

  finance_manager: ac.newRole({
    order: ["read", "refund"],
    payment: ["read", "reconcile"],
    entitlement: ["read"],
    printOrder: ["read"],
    pricing: ["read"],
    cost: ["read", "manage"],
    customer: ["read", "export"],
    analytics: ["read"],
    audit: ["read"],
  }),

  dispatch_officer: ac.newRole({
    printOrder: ["read"],
    fulfillment: ["read", "dispatch", "verify_pickup"],
  }),

  support_agent: ac.newRole({
    user: ["list", "get"],
    session: ["list"],
    customer: ["read"],
    order: ["read"],
    payment: ["read"],
    entitlement: ["read"],
    printOrder: ["read"],
    bulkJob: ["read"],
    support: ["read", "reply", "assign", "internal_note"],
    review: ["read"],
  }),

  marketing_manager: ac.newRole({
    template: ["read"],
    campaign: ["read", "manage"],
    segment: ["read", "manage"],
    notification: ["manage"],
    bundle: ["read", "manage"],
    review: ["read", "moderate"],
    customer: ["read"],
    ai: ["read"],
    analytics: ["read"],
  }),

  // Customers have no administrative permissions. Ownership of their own resources is enforced per-service.
  customer: ac.newRole({}),
} satisfies Record<RoleName, unknown>;

export function isRoleName(value: string): value is RoleName {
  return (ROLE_NAMES as readonly string[]).includes(value);
}

/** Parses the Better Auth admin-plugin role column ("a,b") into known role names. Unknown roles are dropped. */
export function parseRoles(role: string | null | undefined): RoleName[] {
  if (!role) return ["customer"];
  const parsed = role
    .split(",")
    .map((r) => r.trim())
    .filter(isRoleName);
  return parsed.length ? [...new Set(parsed)] : ["customer"];
}

export function serializeRoles(list: readonly RoleName[]): string {
  const unique = [...new Set(list)];
  return (unique.length ? unique : ["customer"]).join(",");
}

export function isStaff(role: string | null | undefined): boolean {
  return parseRoles(role).some((r) => r !== "customer");
}

/**
 * True when every requested action is granted by at least one of the user's roles
 * (permissions of multiple roles are combined as a union).
 */
export function hasPermission(role: string | null | undefined, request: PermissionRequest): boolean {
  const userRoles = parseRoles(role);
  const entries = Object.entries(request) as [Resource, string[]][];
  if (entries.length === 0) return false;
  return entries.every(([resource, actions]) =>
    actions.every((action) =>
      userRoles.some((name) => roles[name].authorize({ [resource]: [action] } as never).success),
    ),
  );
}

/** Shared with client-side form validation. */
export const MIN_PASSWORD_LENGTH = 10;
