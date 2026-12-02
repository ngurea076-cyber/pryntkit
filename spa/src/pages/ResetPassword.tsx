import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Lock, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router-dom";
import type { z } from "zod";
import { AuthActions, AuthSplit } from "@/components/auth/auth-split";
import { LineField } from "@/components/auth/line-field";
import { PasswordChecklist } from "@/components/auth/sign-up-form";
import { api, ApiError } from "@/lib/api";
import { resetPasswordSchema } from "@/lib/validation/auth";

type Values = z.infer<typeof resetPasswordSchema>;

/** Landing page for the emailed link: /reset-password?token=…&email=… */
export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const email = params.get("email") ?? "";
  const [done, setDone] = useState(false);
  const [linkError, setLinkError] = useState(!token || !email);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(resetPasswordSchema), mode: "onTouched" });

  async function onSubmit(v: Values) {
    setServerError(null);
    try {
      await api.post("/auth/reset-password", { token, email, password: v.password, password_confirmation: v.confirmPassword });
      setDone(true);
    } catch (e) {
      if (e instanceof ApiError && e.errors?.token) setLinkError(true);
      else setServerError(e instanceof ApiError && e.status === 429 ? "Too many attempts. Please wait a minute and try again." : e instanceof Error ? e.message : "Could not reset your password.");
    }
  }

  const retry = `/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`;

  return (
    <AuthSplit
      title={done ? "Password updated" : linkError ? "Link expired" : "Set a new password"}
      subtitle={done ? "You can now sign in with your new password." : linkError ? "This reset link is invalid or has already been used." : <>For <strong className="font-medium text-foreground">{email}</strong></>}
      switchText="Remembered it?"
      switchLabel="Sign in"
      switchTo="/sign-in"
      panelHeading="Almost there"
      panelMessage="Choose a new password and pick up where you left off."
    >
      {done ? (
        <div className="grid gap-6">
          <div className="flex items-center gap-4 rounded-2xl bg-success-soft p-5 text-sm text-success">
            <CheckCircle2 className="size-6 shrink-0" />
            For your security, you've been signed out on other devices.
          </div>
          <Link to="/sign-in" className="inline-flex h-12 w-fit items-center rounded-full bg-primary px-8 text-[15px] font-semibold text-white hover:bg-primary-hover">
            Sign in
          </Link>
        </div>
      ) : linkError ? (
        <div className="grid gap-6">
          <div className="flex items-start gap-4 rounded-2xl bg-secondary p-5 text-sm text-secondary-foreground">
            <TriangleAlert className="size-5 shrink-0 text-warning" />
            Reset links expire after 60 minutes and work only once. Request a new one and use the latest email.
          </div>
          <Link to={retry} className="inline-flex h-12 w-fit items-center rounded-full bg-primary px-8 text-[15px] font-semibold text-white hover:bg-primary-hover">
            Request a new link
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-5" noValidate>
          {serverError && (
            <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{serverError}</p>
          )}
          {/* Lets password managers save the new password against the right account. */}
          <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
          <div className="grid gap-2.5">
            <LineField label="New password" icon={Lock} type="password" autoComplete="new-password" autoFocus error={errors.password} {...register("password")} />
            <PasswordChecklist password={watch("password") ?? ""} />
          </div>
          <LineField label="Re-type new password" icon={Lock} type="password" autoComplete="new-password" error={errors.confirmPassword} {...register("confirmPassword")} />
          <AuthActions label="Reset password" loading={isSubmitting} />
        </form>
      )}
    </AuthSplit>
  );
}
