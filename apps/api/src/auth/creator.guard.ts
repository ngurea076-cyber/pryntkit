import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { isStaff } from "@pryntkit/auth/permissions";
import type { AuthenticatedRequest } from "./auth.types.js";

/** Whether this user may use event features: creator accounts, plus staff (who oversee them). */
export function canUseEventFeatures(user: { accountType?: string | null; role?: string | null } | undefined): boolean {
  return !!user && (user.accountType === "creator" || isStaff(user.role));
}

/**
 * Event organizer features (campaigns, poster templates, integrations) are for creator accounts.
 * Anyone can switch in Account settings. Unauthenticated requests are left to the session guard.
 */
@Injectable()
export class CreatorGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const user = ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth?.user;
    if (!user) return true;
    if (canUseEventFeatures(user as { accountType?: string; role?: string })) return true;
    throw new ForbiddenException({
      message: "Event features are part of creator accounts. Switch to a creator account in Account settings.",
      code: "CREATOR_ACCOUNT_REQUIRED",
    });
  }
}
