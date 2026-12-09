import { zodResolver } from "@hookform/resolvers/zod";
import { Mail, MailCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router-dom";
import type { z } from "zod";
import { AuthActions, AuthSplit } from "@/components/auth/auth-split";
import { LineField } from "@/components/auth/line-field";
import { api, ApiError } from "@/lib/api";
import { forgotPasswordSchema } from "@/lib/validation/auth";

type Values = z.infer<typeof forgotPasswordSchema>;

const RESEND_SECONDS = 60;

export function ForgotPassword() {
  const [params] = useSearchParams();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<Values>({ resolver: zodResolver(forgotPasswordSchema), mode: "onTouched", defaultValues: { email: params.get("email") ?? "" } });

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function send(email: string) {
    setServerError(null);
    try {
      await api.post("/auth/forgot-password", { email });
      setSentTo(email);
      setCooldown(RESEND_SECONDS);
    } catch (e) {
      setServerError(
        e instanceof ApiError && e.status === 429
          ? "Too many requests. Please wait a minute and try again."
          : "We couldn't send the email right now. Please try again.",
      );
    }
  }

  return (
    <AuthSplit
      title={sentTo ? "Check your email" : "Forgot password?"}
      subtitle={sentTo ? "Enter the one-time code from the email to choose a new password." : "Enter your account email and we'll send you a one-time reset code."}
      switchText="Remembered it?"
      switchLabel="Sign in"
      switchTo="/sign-in"
      panelHeading="It happens to everyone"
      panelMessage="We'll get you back to your designs in no time."
    >
      {sentTo ? (
        <div className="grid gap-6">
          <div className="flex items-start gap-4 rounded-2xl bg-secondary p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-primary-text shadow-sm"><MailCheck className="size-5" /></span>
            <p className="text-sm leading-relaxed text-secondary-foreground">
              If an account exists for <strong className="font-semibold">{sentTo}</strong>, a reset code is on its way. It expires in 10 minutes.
              Check your spam folder if you don't see it.
            </p>
          </div>
          <Link to={`/reset-password?email=${encodeURIComponent(sentTo)}`} className="inline-flex h-12 w-fit items-center rounded-full bg-primary px-8 text-[15px] font-semibold text-primary-foreground hover:bg-primary-hover">
            Enter reset code
          </Link>
          {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <button
              type="button"
              disabled={cooldown > 0}
              onClick={() => send(sentTo)}
              className="font-medium text-primary-text hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend email"}
            </button>
            <button type="button" onClick={() => setSentTo(null)} className="font-medium text-muted-foreground hover:text-foreground">
              Use a different email
            </button>
          </div>
          <Link to="/sign-in" className="inline-flex h-12 w-fit items-center rounded-full bg-primary px-8 text-[15px] font-semibold text-primary-foreground hover:bg-primary-hover">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit((v) => send(v.email))} className="grid gap-6" noValidate>
          {serverError && (
            <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{serverError}</p>
          )}
          <LineField
            label="Email address"
            icon={Mail}
            type="email"
            autoComplete="email"
            autoFocus
            error={errors.email}
            valid={!!dirtyFields.email && !errors.email && !!getValues("email")}
            {...register("email")}
          />
          <AuthActions label="Send code" loading={isSubmitting} />
        </form>
      )}
    </AuthSplit>
  );
}
