import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { Badge } from "@pryntkit/ui/components/primitives";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { useLocation, useSearchParams } from "react-router-dom";
import type { z } from "zod";
import { FormField } from "@/components/form-field";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/permissions";
import { profileSchema } from "@/lib/validation/auth";
import { Support } from "./Support";

function SettingsSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 rounded-2xl border p-5">
      <div className="grid gap-1">
        <h2 className="text-lg font-medium">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

type ProfileValues = z.infer<typeof profileSchema>;

function ProfileForm() {
  const { user, refresh } = useAuth();
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
    reset,
  } = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: { name: user?.name ?? "", username: user?.username ?? "", phone: user?.phone ?? "" } });

  async function onSubmit(values: ProfileValues) {
    const normalized = { ...values, username: values.username.trim().toLowerCase() };
    setErrorMessage(null);
    try {
      await api.patch("/account/profile", { name: normalized.name, username: normalized.username || null, phone: normalized.phone || null });
      reset(normalized);
      setStatus("saved");
      await refresh();
    } catch (e) {
      setErrorMessage(e instanceof ApiError && e.errors?.username?.[0] || (e instanceof Error ? e.message : "Couldn't save. Try again."));
      setStatus("error");
    }
  }

  return (
    <SettingsSection title="Profile" description="Your name appears on receipts and print orders.">
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <FormField label="Full name" autoComplete="name" error={errors.name} {...register("name")} />
        <FormField label="Username" autoComplete="username" hint="3–30 letters, numbers or underscores." error={errors.username} {...register("username")} />
        <FormField label="Mobile number" type="tel" autoComplete="tel" hint="Used for delivery and pickup updates." error={errors.phone} {...register("phone")} />
        <div className="flex items-center gap-3">
          <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
            Save changes
          </Button>
          {status === "saved" && <span className="text-sm text-success">Saved.</span>}
          {status === "error" && <span className="text-sm text-destructive">{errorMessage}</span>}
        </div>
      </form>
    </SettingsSection>
  );
}

function MarketingPreferences() {
  const { user, refresh } = useAuth();
  const [enabled, setEnabled] = useState(!!user?.marketingOptIn);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function update(value: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      await api.patch("/account/profile", { marketing_opt_in: value });
      setEnabled(value);
      await refresh();
      setMessage(value ? "You are subscribed to occasional offers." : "You are unsubscribed from offers.");
    } catch {
      setMessage("Couldn’t update this preference. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsSection title="Email offers" description="Choose whether PryntKit can email you promotions and new template announcements. You can unsubscribe at any time.">
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" checked={enabled} disabled={busy} onChange={(e) => void update(e.target.checked)} className="accent-primary" />
        Receive occasional promotional emails
      </label>
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    </SettingsSection>
  );
}

export function Settings() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();

  useEffect(() => {
    if (location.hash !== "#support") return;
    const frame = window.requestAnimationFrame(() => document.getElementById("support")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [location.hash, user]);

  if (!user) return null;

  return (
    <div className="grid max-w-3xl gap-8">
      <div className="space-y-2">
        <h1 className="text-[28px] font-medium">Account settings</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{user.email}</span>
          {user.roles.map((r) => (
            <Badge key={r} variant={r === "customer" ? "secondary" : "default"}>
              {ROLE_LABELS[r] ?? r}
            </Badge>
          ))}
        </div>
      </div>

      {params.get("verified") === "1" && (
        <Alert variant="success">
          <AlertDescription>Your email address is verified. Welcome to PryntKit!</AlertDescription>
        </Alert>
      )}

      <ProfileForm />
      <MarketingPreferences />
      <section id="support" className="scroll-mt-24">
        <Support />
      </section>
    </div>
  );
}
