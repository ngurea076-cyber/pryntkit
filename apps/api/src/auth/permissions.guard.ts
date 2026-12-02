import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { hasPermission, type PermissionRequest } from "@pryntkit/auth/permissions";
import { REQUIRED_PERMISSIONS } from "./auth.decorators.js";
import type { AuthenticatedRequest } from "./auth.types.js";

/** Global guard, runs after SessionGuard. Only acts on routes decorated with @RequirePermissions. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PermissionRequest | undefined>(REQUIRED_PERMISSIONS, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.auth || !hasPermission(req.auth.user.role, required)) {
      throw new ForbiddenException("You do not have permission to perform this action");
    }
    return true;
  }
}
