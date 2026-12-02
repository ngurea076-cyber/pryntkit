"use client";

import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { FormField } from "@/components/form-field";
import { authClient } from "@/lib/auth-client";
import { signInSchema } from "@/lib/validation/auth";

type Values = z.infer<typeof signInSchema>;

export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(signInSchema) });

  async function onSubmit(values: Values) {
    setServerError(null);
    setUnverifiedEmail(null);
    const { error } = await authClient.signIn.email({ email: values.email, password: values.password });
    if (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") {
        setUnverifiedEmail(values.email);
        return;
      }
      setServerError(
        error.status === 429
          ? "Too many sign-in attempts. Please wait a minute and try again."
          : "Incorrect email or password.",
      );
      return;
    }
    router.push(next as never);
    router.refresh();
  }

  async function resendVerification() {
    if (!unverifiedEmail) return;
    await authClient.sendVerificationEmail({ email: unverifiedEmail, callbackURL: "/dashboard?verified=1" });
    setResent(true);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
      {serverError && (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}
      {unverifiedEmail && (
        <Alert>
          <AlertDescription>
            <span>Please verify your email address before signing in.</span>
            {resent ? (
              <span className="text-success">A new verification link is on its way.</span>
            ) : (
              <Button type="button" variant="link" className="h-auto p-0" onClick={() => void resendVerification()}>
                Resend verification email
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
      <FormField label="Email" type="email" autoComplete="email" error={errors.email} {...register("email")} />
      <div className="grid gap-2">
        <FormField
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password}
          {...register("password")}
        />
        <Link href="/forgot-password" className="justify-self-end text-sm text-primary hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" loading={isSubmitting} className="w-full">
        Sign in
      </Button>
    </form>
  );
}
