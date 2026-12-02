import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { MailCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResendVerificationButton } from "@/components/auth/resend-verification";

export const metadata: Metadata = { title: "Verify your email" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; error?: string }>;
}) {
  const { email, error } = await searchParams;
  return (
    <AuthShell
      title={error ? "Verification link problem" : "Check your inbox"}
      footer={
        <Link href="/sign-in" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      <div className="grid gap-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>
              This verification link is invalid or has expired. Sign in to request a new one.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex gap-3 text-sm text-muted-foreground">
            <MailCheck className="size-5 shrink-0 text-primary" aria-hidden />
            <p>
              We sent a verification link to <strong className="text-foreground">{email ?? "your email"}</strong>.
              Open it to activate your account. The link expires in 1 hour.
            </p>
          </div>
        )}
        {email && !error && <ResendVerificationButton email={email} />}
      </div>
    </AuthShell>
  );
}
