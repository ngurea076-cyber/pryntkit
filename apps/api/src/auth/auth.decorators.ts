import { createParamDecorator, type ExecutionContext, SetMetadata, UnauthorizedException } from "@nestjs/common";
import type { PermissionRequest } from "@pryntkit/auth/permissions";
import type { AuthenticatedRequest, RequestUser } from "./auth.types.js";

export const IS_PUBLIC = "pryntkit:isPublic";
export const REQUIRED_PERMISSIONS = "pryntkit:requiredPermissions";
export const SKIP_ORIGIN_CHECK = "pryntkit:skipOriginCheck";

/** Route does not require a session. A session is still resolved when present (see `OptionalUser`). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Every listed action must be granted by the caller's roles (union across roles). */
export const RequirePermissions = (permissions: PermissionRequest) => SetMetadata(REQUIRED_PERMISSIONS, permissions);

/** For server-to-server endpoints authenticated by other means (e.g. signed payment webhooks). */
export const SkipOriginCheck = () => SetMetadata(SKIP_ORIGIN_CHECK, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): RequestUser => {
  const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!req.auth) throw new UnauthorizedException();
  return req.auth.user;
});

export const OptionalUser = createParamDecorator((_: unknown, ctx: ExecutionContext): RequestUser | null => {
  return ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth?.user ?? null;
});
