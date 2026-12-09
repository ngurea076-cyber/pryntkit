import { zodResolver } from "@hookform/resolvers/zod";
import { Lock, Mail } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import type { z } from "zod";
import { AuthActions } from "@/components/auth/auth-split";
import { GoogleIconButton } from "@/components/auth/google-button";
import { LineField } from "@/components/auth/line-field";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { signInSchema } from "@/lib/validation/auth";

type Values = z.infer<typeof signInSchema>;

export function SignInForm({ next, google = false }: { next: string; google?: boolean }) {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<Values>({ resolver: zodResolver(signInSchema), mode: "onTouched" });

  async function onSubmit(values: Values) {
    setServerError(null);
    try {
      await login(values.email, values.password);
      navigate(next);
    } catch (e) {
      setServerError(
        e instanceof ApiError && e.status === 429
          ? "Too many sign-in attempts. Please wait a minute and try again."
          : "Incorrect email or password.",
      );
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-6" noValidate>
      {serverError && (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{serverError}</p>
      )}
      <LineField label="Email address" icon={Mail} type="email" autoComplete="email" error={errors.email} valid={dirtyFields.email && !errors.email} {...register("email")} />
      <div className="grid gap-3">
        <LineField label="Password" icon={Lock} type="password" autoComplete="current-password" error={errors.password} {...register("password")} />
        <Link to="/forgot-password" className="justify-self-end text-sm font-medium text-primary-text hover:underline">
          Forgot password?
        </Link>
      </div>
      <AuthActions label="Sign In" loading={isSubmitting} google={google && <GoogleIconButton next={next} />} />
    </form>
  );
}
