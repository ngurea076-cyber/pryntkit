import "server-only";
import { hasPermission, isStaff, type PermissionRequest } from "@pryntkit/auth/permissions";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";

/** Session for the current request (deduplicated per render). Validated against the database. */
export const getSession = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers(), query: { disableCookieCache: true } });
  return session && !session.user.banned ? session : null;
});

export async function requireSession(returnTo: string) {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(returnTo)}`);
  return session;
}

/** Gate for admin pages. UI-level only: the API independently enforces permissions on every request. */
export async function requireStaff(returnTo: string, permission?: PermissionRequest) {
  const session = await requireSession(returnTo);
  if (!isStaff(session.user.role)) redirect("/forbidden");
  if (permission && !hasPermission(session.user.role, permission)) redirect("/forbidden");
  return session;
}
