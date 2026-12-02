import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { googleConfigured } from "@pryntkit/auth";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const raw = (await searchParams).next;
  const next = raw ? safeRedirectPath(raw) : undefined;
  if (await getSession()) redirect((next ?? "/account") as never);
  return (
    <AuthShell
      layout="split"
      title="Create your account"
      description="Customize templates, download print-ready files and order prints."
      footer={
        <>
          Already have an account?{" "}
          <Link href={(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in") as never} className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm next={next} google={googleConfigured()} />
    </AuthShell>
  );
}
