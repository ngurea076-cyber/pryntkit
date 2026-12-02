import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { requireSession } from "@/lib/session";

/** Landing page for brand-new social sign-ups: applies the account type chosen on the sign-up form. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ type?: string; next?: string }> }) {
  const { type, next } = await searchParams;
  const target = safeRedirectPath(next, "/dashboard");
  const session = await requireSession(`/welcome?${new URLSearchParams({ ...(type ? { type } : {}), next: target }).toString()}`);
  if (type === "creator" && (session.user as { accountType?: string }).accountType !== "creator") {
    await auth.api.updateUser({ headers: await headers(), body: { accountType: "creator" } });
  }
  redirect(target as never);
}
