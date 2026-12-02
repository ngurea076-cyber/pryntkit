"use client";

import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { GoogleButton, OrDivider } from "@/components/auth/google-button";
import { FormField } from "@/components/form-field";
import { authClient } from "@/lib/auth-client";
import { signUpPasswordRequirements, signUpSchema } from "@/lib/validation/auth";

type Values = z.infer<typeof signUpSchema>;

/** `next`: where to continue after the account exists (e.g. back to a guest design). */
export function SignUpForm({ next, google = false }: { next?: string; google?: boolean }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(signUpSchema) });
  const passwordValue = watch("password", "");

  async function onSubmit(values: Values) {
    setServerError(null);
    const { data, error } = await authClient.signUp.email({
      name: values.name,
      email: values.email,
      password: values.password,
      accountType: "personal",
      callbackURL: next ?? "/dashboard?verified=1",
    });
    if (error) {
      setServerError(
        error.code === "USER_ALREADY_EXISTS" || error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
          ? "An account with this email already exists. Try signing in instead."
          : (error.message ?? "We couldn't create your account. Please try again."),
      );
      return;
    }
    // A session token means verification is not required and the user is already signed in.
    if (data?.token) {
      router.push((next ?? "/dashboard") as never);
      router.refresh();
      return;
    }
    router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-3.5" noValidate>
      {serverError && (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}
      <FormField label="Full name" autoComplete="name" error={errors.name} {...register("name")} />
      <FormField label="Email" type="email" autoComplete="email" error={errors.email} {...register("email")} />
      <FormField
        label="Password"
        type="password"
        autoComplete="new-password"
        error={errors.password}
        {...register("password")}
      />
      <ul aria-label="Password requirements" className="-mt-1 grid grid-cols-2 gap-x-3 gap-y-1.5">
        {signUpPasswordRequirements.map((requirement) => {
          const met = requirement.test(passwordValue);
          return (
            <li key={requirement.label} className={`flex items-center gap-1.5 text-[11px] ${met ? "text-success" : "text-muted-foreground"}`}>
              <span aria-hidden className={`flex size-3.5 shrink-0 items-center justify-center rounded-full border ${met ? "border-success bg-success text-white" : "border-input"}`}>
                {met && <span className="text-[9px] leading-none">✓</span>}
              </span>
              {requirement.label}
            </li>
          );
        })}
      </ul>
      <Button type="submit" loading={isSubmitting} className="mt-1 w-full">
        Create account
      </Button>
      <div className="grid gap-3 pt-1">
        <OrDivider label="or sign up with" />
        <GoogleButton next={next ?? "/dashboard"} accountType="personal" available={google} />
      </div>
    </form>
  );
}
