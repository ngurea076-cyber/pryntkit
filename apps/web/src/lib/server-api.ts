import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

/**
 * Server-side GET to the NestJS API on behalf of the signed-in user (forwards the session cookie).
 * Never cached: responses are user-specific.
 */
export async function userApi<T>(path: `/${string}`, opts: { returnTo?: string } = {}): Promise<T> {
  const cookie = (await headers()).get("cookie") ?? "";
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    cache: "no-store",
    headers: { cookie, Accept: "application/json" },
  });
  if (res.status === 401) redirect(`/sign-in?next=${encodeURIComponent(opts.returnTo ?? "/dashboard")}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`API ${path} responded ${res.status}`);
  return (await res.json()) as T;
}

/** Same as userApi but returns null instead of redirecting when signed out or on failure (for optional UI). */
export async function optionalUserApi<T>(path: `/${string}`): Promise<T | null> {
  const cookie = (await headers()).get("cookie");
  if (!cookie) return null;
  try {
    const res = await fetch(`${API_URL}/api/v1${path}`, { cache: "no-store", headers: { cookie, Accept: "application/json" } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
