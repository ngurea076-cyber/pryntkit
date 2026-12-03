import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { Badge } from "@pryntkit/ui/components/primitives";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { z } from "zod";
import { AccountTypePicker, type AccountType } from "@/components/auth/account-type-picker";
import { FormField } from "@/components/form-field";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/permissions";
import { changePasswordSchema, profileSchema } from "@/lib/validation/auth";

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
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
    reset,
  } = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: { name: user?.name ?? "", phone: user?.phone ?? "" } });

  async function onSubmit(values: ProfileValues) {
    try {
      await api.patch("/account/profile", { name: values.name, phone: values.phone || null });
      reset(values);
      setStatus("saved");
      await refresh();
    } catch {
      setStatus("error");
    }
  }

  return (
    <SettingsSection title="Profile" description="Your name appears on receipts and print orders.">
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <FormField label="Full name" autoComplete="name" error={errors.name} {...register("name")} />
        <FormField label="Mobile number" type="tel" autoComplete="tel" hint="Used for delivery and pickup updates." error={errors.phone} {...register("phone")} />
        <div className="flex items-center gap-3">
          <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
            Save changes
          </Button>
          {status === "saved" && <span className="text-sm text-success">Saved.</span>}
          {status === "error" && <span className="text-sm text-destructive">Couldn&apos;t save. Try again.</span>}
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

function AccountTypeSection() {
  const { user, setAccountType } = useAuth();
  const [value, setValue] = useState<AccountType>(user?.accountType === "creator" ? "creator" : "personal");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function change(next: AccountType) {
    if (next === value || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await setAccountType(next);
      setValue(next);
      setMessage({ kind: "ok", text: next === "creator" ? "You're now a creator. Event tools are in your dashboard menu." : "Switched to a personal account." });
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof Error ? e.message : "Couldn't switch account type" });
    }
    setBusy(false);
  }

  return (
    <SettingsSection title="Account type" description="Switch any time. Your designs, purchases and events are kept either way.">
      <AccountTypePicker value={value} onChange={change} disabled={busy} />
      {message && <p className={message.kind === "ok" ? "text-sm text-success" : "text-sm text-destructive"}>{message.text}</p>}
    </SettingsSection>
  );
}

type PasswordValues = z.infer<typeof changePasswordSchema>;

function ChangePasswordForm() {
  const [status, setStatus] = useState<"idle" | "saved">("idle");
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({ resolver: zodResolver(changePasswordSchema), defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "", revokeOtherSessions: false } });

  async function onSubmit(values: PasswordValues) {
    setServerError(null);
    try {
      await api.post("/account/change-password", { currentPassword: values.currentPassword, newPassword: values.newPassword });
      reset({ currentPassword: "", newPassword: "", confirmPassword: "", revokeOtherSessions: false });
      setStatus("saved");
    } catch (e) {
      const msg = e instanceof ApiError && e.errors?.currentPassword?.[0];
      setServerError(msg || (e instanceof Error ? e.message : "Couldn't change your password."));
    }
  }

  return (
    <SettingsSection title="Password" description="Use at least 10 characters.">
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <FormField label="Current password" type="password" autoComplete="current-password" error={errors.currentPassword} {...register("currentPassword")} />
        <FormField label="New password" type="password" autoComplete="new-password" error={errors.newPassword} {...register("newPassword")} />
        <FormField label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirmPassword} {...register("confirmPassword")} />
        {serverError && (
          <Alert variant="destructive">
            <AlertDescription>{serverError}</AlertDescription>
          </Alert>
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" loading={isSubmitting}>
            Update password
          </Button>
          {status === "saved" && <span className="text-sm text-success">Password updated.</span>}
        </div>
      </form>
    </SettingsSection>
  );
}

function DeleteAccountSection() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function doDelete() {
    setBusy(true);
    setError(null);
    try {
      await api.post("/account/delete", { password });
      await refresh();
      navigate("/", { replace: true });
    } catch (e) {
      const msg = e instanceof ApiError && e.errors?.password?.[0];
      setError(msg || (e instanceof Error ? e.message : "Couldn't delete your account."));
      setBusy(false);
    }
  }

  return (
    <SettingsSection title="Delete account" description="Permanently delete your profile and designs. Order and invoice records are kept as the law requires.">
      {!confirming ? (
        <Button variant="destructive" className="justify-self-start" onClick={() => setConfirming(true)}>
          Delete my account
        </Button>
      ) : (
        <div className="grid gap-3">
          <FormField label="Confirm your password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-3">
            <Button variant="destructive" loading={busy} disabled={!password} onClick={doDelete}>
              Permanently delete
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </SettingsSection>
  );
}

export function Settings() {
  const { user } = useAuth();
  const [params] = useSearchParams();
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
      <AccountTypeSection />
      <ChangePasswordForm />
      <DeleteAccountSection />
    </div>
  );
}
