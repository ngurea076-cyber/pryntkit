import type { AuthSession } from "@pryntkit/auth";
import type { Request } from "express";

export type RequestUser = AuthSession["user"];

export interface AuthenticatedRequest extends Request {
  auth?: { user: RequestUser; session: AuthSession["session"] };
}

export const AUTH = Symbol("BETTER_AUTH");
