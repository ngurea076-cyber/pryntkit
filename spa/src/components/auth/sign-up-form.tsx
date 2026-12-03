import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, Check, Circle, Lock, Mail, Palette, User } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import type { z } from "zod";
import { cn } from "@pryntkit/ui/lib/utils";
import { AuthActions } from "@/components/auth/auth-split";
import { ACCOUNT_TYPE_OPTIONS, type AccountType } from "@/components/auth/account-type-picker";
import { GoogleIconButton } from "@/components/auth/google-button";
import { LineField } from "@/components/auth/line-field";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { MIN_PASSWORD_LENGTH, signUpSchema } from "@/lib/validation/auth";

type Values = z.infer<typeof signUpSchema>;

const ICONS = { personal: Palette, creator: CalendarDays } as const;

/** `next`: where to continue after the account exists (e.g. back to a guest design). */
export function SignUpForm({ next, google = false }: { next?: string; google?: boolean }) {
  const [accountType, setAccountType] = useState<AccountType>("personal");
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const navigate = useNavigate();
  const { register: registerUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<Values>({ resolver: zodResolver(signUpSchema), mode: "onTouched" });

  const password = watch("password") ?? "";
  const ok = (f: keyof Values) => !!dirtyFields[f] && !errors[f];

  async function onSubmit(values: Values) {
    setServerError(null);
    try {
      await registerUser({ name: values.name, email: values.email, password: values.password, account_type: accountType, marketing_opt_in: marketingOptIn });
      navigate(next ?? "/dashboard");
    } catch (e) {
      const duplicate = e instanceof ApiError && !!e.errors?.email?.some((m) => /taken|exists|already/i.test(m));
      setServerError(
        duplicate
          ? "An account with this email already exists. Try signing in instead."
          : e instanceof Error
            ? e.message
            : "We couldn't create your account. Please try again.",
      );
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-5" noValidate>
      {/* Account type: compact segmented control */}
      <div className="grid gap-2">
        <div role="radiogroup" aria-label="Account type" className="grid grid-cols-2 gap-1 rounded-full bg-secondary p-1">
          {ACCOUNT_TYPE_OPTIONS.map((o) => {
            const Icon = ICONS[o.id];
            const active = accountType === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setAccountType(o.id)}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium transition-colors",
                  active ? "bg-white text-primary shadow-sm" : "text-secondary-foreground/70 hover:text-secondary-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden /> {o.title}
              </button>
            );
          })}
        </div>
        <p className="px-2 text-xs text-muted-foreground">{ACCOUNT_TYPE_OPTIONS.find((o) => o.id === accountType)?.body}</p>
      </div>

      {serverError && (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{serverError}</p>
      )}

      <LineField label="Full name" icon={User} autoComplete="name" error={errors.name} valid={ok("name")} {...register("name")} />
      <LineField label="Email address" icon={Mail} type="email" autoComplete="email" error={errors.email} valid={ok("email")} {...register("email")} />

      <div className="grid gap-2.5">
        <LineField label="Password" icon={Lock} type="password" autoComplete="new-password" error={errors.password} {...register("password")} />
        <PasswordChecklist password={password} />
      </div>

      <LineField label="Re-type password" icon={Lock} type="password" autoComplete="new-password" error={errors.confirmPassword} {...register("confirmPassword")} />

      <label className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <input type="checkbox" checked={marketingOptIn} onChange={(e) => setMarketingOptIn(e.target.checked)} className="mt-0.5 accent-primary" />
        <span>Email me occasional PryntKit offers and new template announcements. I can unsubscribe at any time.</span>
      </label>

      <AuthActions label="Sign Up" loading={isSubmitting} google={google && <GoogleIconButton next={next ?? "/dashboard"} accountType={accountType} />} />
    </form>
  );
}

/** Live password guidance. Only the length rule is required; the others are strength tips. */
export function PasswordChecklist({ password }: { password: string }) {
  const rules = [
    { label: `At least ${MIN_PASSWORD_LENGTH} characters`, met: password.length >= MIN_PASSWORD_LENGTH },
    { label: "A number (0–9) or a symbol (recommended)", met: /[\d\W_]/.test(password) },
    { label: "Lowercase (a–z) and uppercase (A–Z) (recommended)", met: /[a-z]/.test(password) && /[A-Z]/.test(password) },
  ];
  return (
    <ul className="grid gap-1 pl-1" aria-label="Password requirements">
      {rules.map((r) => (
        <li key={r.label} className={cn("flex items-center gap-2.5 text-xs", r.met ? "text-success" : "text-muted-foreground")}>
          {r.met ? <Check className="size-3.5" aria-hidden /> : <Circle className="size-1.5 fill-current" aria-hidden />}
          <span>{r.label}</span>
          <span className="sr-only">{r.met ? "(met)" : "(not met)"}</span>
        </li>
      ))}
    </ul>
  );
}
