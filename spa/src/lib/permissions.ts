// Client-side mirror of the server permission grants (app/Support/Permissions.php).
// Used only to show/hide admin UI; the API re-checks every request.

type Grants = Record<string, string[]>;

export const ROLE_LABELS: Record<string, string> = {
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

const ROLE_GRANTS: Record<string, Grants> = {
  template_designer: { template: ["read", "create", "update", "publish", "archive", "import"], category: ["manage"], bundle: ["read"], analytics: ["read"] },
  print_manager: { printOrder: ["read", "update", "quote", "assign", "cancel"], printCatalog: ["read", "manage"], pricing: ["read", "manage"], production: ["read", "operate", "qc", "schedule"], fulfillment: ["read", "dispatch", "verify_pickup"], cost: ["read", "manage"], bulkJob: ["read"], customer: ["read"], analytics: ["read"] },
  print_operator: { printOrder: ["read", "update"], printCatalog: ["read"], production: ["read", "operate", "qc"] },
  finance_manager: { order: ["read", "refund"], payment: ["read", "reconcile"], entitlement: ["read"], printOrder: ["read"], pricing: ["read"], cost: ["read", "manage"], customer: ["read", "export"], analytics: ["read"], audit: ["read"] },
  dispatch_officer: { printOrder: ["read"], fulfillment: ["read", "dispatch", "verify_pickup"] },
  support_agent: { user: ["list", "get"], session: ["list"], customer: ["read"], order: ["read"], payment: ["read"], entitlement: ["read"], printOrder: ["read"], bulkJob: ["read"], support: ["read", "reply", "assign", "internal_note"], review: ["read"] },
  marketing_manager: { template: ["read"], campaign: ["read", "manage"], segment: ["read", "manage"], notification: ["manage"], bundle: ["read", "manage"], review: ["read", "moderate"], customer: ["read"], ai: ["read"], analytics: ["read"] },
  customer: {},
};

export function can(roles: string[], resource: string, action: string): boolean {
  return roles.some((role) => {
    if (role === "super_admin") return true;
    return (ROLE_GRANTS[role]?.[resource] ?? []).includes(action);
  });
}
