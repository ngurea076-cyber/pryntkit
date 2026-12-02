"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";
import { FormField } from "@/components/form-field";
import { authClient } from "@/lib/auth-client";
import { changePasswordSchema } from "@/lib/validation/auth";
import { SettingsSection } from "./section";

type Values = z.infer<typeof changePasswordSchema>;

export function ChangePasswordForm() {
  const router = useRouter();
  const [status, setStatus] = useState<{ kind: "idle" | "saved" | "error"; message?: string }>({ kind: "idle" });
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "", revokeOtherSessions: true },
  });

  async function onSubmit(values: Values) {
    const { error } = await authClient.changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
      revokeOtherSessions: values.revokeOtherSessions,
    });
    if (error) {
      setStatus({
        kind: "error",
        message: error.code === "INVALID_PASSWORD" ? "Your current password is incorrect." : "Couldn't change password.",
      });
      return;
    }
    reset();
    setStatus({ kind: "saved" });
    router.refresh();
  }

  return (
    <SettingsSection title="Password">
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <FormField
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword}
          {...register("currentPassword")}
        />
        <FormField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters."
          error={errors.newPassword}
          {...register("newPassword")}
        />
        <FormField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword}
          {...register("confirmPassword")}
        />
        <Controller
          control={control}
          name="revokeOtherSessions"
          render={({ field }) => (
            <Label className="font-normal">
              <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
              Sign out of all other devices
            </Label>
          )}
        />
        <div className="flex items-center gap-3">
          <Button type="submit" loading={isSubmitting}>
            Change password
          </Button>
          {status.kind === "saved" && <span className="text-sm text-success">Password changed.</span>}
          {status.kind === "error" && <span className="text-sm text-destructive">{status.message}</span>}
        </div>
      </form>
    </SettingsSection>
  );
}
