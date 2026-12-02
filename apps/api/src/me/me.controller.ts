import { Controller, Get, Module } from "@nestjs/common";
import { hasPermission, isStaff, parseRoles, statements } from "@pryntkit/auth/permissions";
import { CurrentUser } from "../auth/auth.decorators.js";
import type { RequestUser } from "../auth/auth.types.js";

/** Flattened "resource:action" list of what the caller may do. For UI gating only — the API re-checks every request. */
export function grantedPermissions(role: string | null | undefined): string[] {
  const granted: string[] = [];
  for (const [resource, actions] of Object.entries(statements)) {
    for (const action of actions) {
      if (hasPermission(role, { [resource]: [action] })) granted.push(`${resource}:${action}`);
    }
  }
  return granted;
}

@Controller("me")
export class MeController {
  @Get()
  me(@CurrentUser() user: RequestUser) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      image: user.image ?? null,
      phone: (user as { phone?: string | null }).phone ?? null,
      roles: parseRoles(user.role),
      isStaff: isStaff(user.role),
      permissions: grantedPermissions(user.role),
      createdAt: user.createdAt,
    };
  }
}

@Module({ controllers: [MeController] })
export class MeModule {}
