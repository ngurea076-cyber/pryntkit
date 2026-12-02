"use client";

import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { FormField } from "@/components/form-field";
import { authClient } from "@/lib/auth-client";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validation/auth";

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema) });

  async function onSubmit({ email }: z.infer<typeof forgotPasswordSchema>) {
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    if (error?.status === 429) {
      setRateLimited(true);
      return;
    }
    // Same response whether or not the account exists, to avoid revealing registered emails.
    setSent(true);
  }

  if (sent) {
    return (
      <Alert variant="success">
        <AlertDescription>
          If an account exists for that email, a password reset link is on its way. The link expires in 1 hour.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
      {rateLimited && (
        <Alert variant="destructive">
          <AlertDescription>Too many requests. Please wait a few minutes and try again.</AlertDescription>
        </Alert>
      )}
      <FormField label="Email" type="email" autoComplete="email" error={errors.email} {...register("email")} />
      <Button type="submit" loading={isSubmitting} className="w-full">
        Send reset link
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [status, setStatus] = useState<"idle" | "done" | "invalid">("idle");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof resetPasswordSchema>>({ resolver: zodResolver(resetPasswordSchema) });

  async function onSubmit({ password }: z.infer<typeof resetPasswordSchema>) {
    const { error } = await authClient.resetPassword({ newPassword: password, token });
    setStatus(error ? "invalid" : "done");
  }

  if (status === "done") {
    return (
      <div className="grid gap-4">
        <Alert variant="success">
          <AlertDescription>Your password has been changed and you have been signed out everywhere.</AlertDescription>
        </Alert>
        <Button asChild>
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
      {status === "invalid" && (
        <Alert variant="destructive">
          <AlertDescription>
            This reset link is invalid or has expired.{" "}
            <Link href="/forgot-password" className="underline">
              Request a new one
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}
      <FormField
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters."
        error={errors.password}
        {...register("password")}
      />
      <FormField
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword}
        {...register("confirmPassword")}
      />
      <Button type="submit" loading={isSubmitting} className="w-full">
        Set new password
      </Button>
    </form>
  );
}
