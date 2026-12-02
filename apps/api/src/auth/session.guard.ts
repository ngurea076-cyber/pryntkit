import { type CanActivate, type ExecutionContext, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Auth } from "@pryntkit/auth";
import { IS_PUBLIC } from "./auth.decorators.js";
import { AUTH, type AuthenticatedRequest } from "./auth.types.js";

export function toFetchHeaders(raw: AuthenticatedRequest["headers"]): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else headers.set(key, value);
  }
  return headers;
}

/**
 * Global guard: resolves the Better Auth session from the request cookies by calling the same
 * Better Auth instance (same secret, same database) that Next.js hosts. Sessions are validated
 * against the database on every request, so revocation and bans take effect immediately.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);

    const session = await this.auth.api.getSession({
      headers: toFetchHeaders(req.headers),
      query: { disableCookieCache: true },
    });

    if (session && !session.user.banned) {
      req.auth = { user: session.user, session: session.session };
      return true;
    }
    if (isPublic) return true;
    throw new UnauthorizedException("Authentication required");
  }
}
