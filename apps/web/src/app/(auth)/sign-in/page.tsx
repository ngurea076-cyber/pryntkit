import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { GoogleButton, OrDivider } from "@/components/auth/google-button";
import { SignInForm } from "@/components/auth/sign-in-form";
import { googleConfigured } from "@pryntkit/auth";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeRedirectPath((await searchParams).next);
  if (await getSession()) redirect(next as never);
  return (
    <AuthShell
      layout="split"
      title="Welcome back"
      description="Sign in to your PryntKit account."
      footer={
        <>
          New here?{" "}
          <Link href={`/sign-up?next=${encodeURIComponent(next)}` as never} className="font-medium text-primary hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <div className="grid gap-4">
        <SignInForm next={next} />
        <div className="grid gap-3">
          <OrDivider label="or continue with" />
          <GoogleButton next={next} available={googleConfigured()} />
        </div>
      </div>
    </AuthShell>
  );
}
