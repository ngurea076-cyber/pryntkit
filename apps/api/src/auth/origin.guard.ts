import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ENV, type Env } from "../config/env.js";
import { SKIP_ORIGIN_CHECK } from "./auth.decorators.js";
import type { AuthenticatedRequest } from "./auth.types.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for cookie-authenticated, state-changing requests: the Origin header must match
 * the site origin. Browsers always send Origin on cross-origin and non-GET requests, and
 * Better Auth session cookies are SameSite=Lax, so this closes the remaining CSRF surface.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowed: Set<string>;

  constructor(
    private readonly reflector: Reflector,
    @Inject(ENV) env: Env,
  ) {
    this.allowed = new Set([new URL(env.APP_URL).origin]);
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (this.reflector.getAllAndOverride<boolean>(SKIP_ORIGIN_CHECK, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const origin = req.headers.origin;
    if (typeof origin === "string" && this.allowed.has(origin)) return true;
    throw new ForbiddenException("Cross-origin request rejected");
  }
}
