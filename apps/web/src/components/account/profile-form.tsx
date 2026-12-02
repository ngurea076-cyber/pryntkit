"use client";

import { Button } from "@pryntkit/ui/components/button";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { FormField } from "@/components/form-field";
import { authClient } from "@/lib/auth-client";
import { profileSchema } from "@/lib/validation/auth";
import { SettingsSection } from "./section";

type Values = z.infer<typeof profileSchema>;

export function ProfileForm({ defaultValues }: { defaultValues: Values }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
    reset,
  } = useForm<Values>({ resolver: zodResolver(profileSchema), defaultValues });

  async function onSubmit(values: Values) {
    const { error } = await authClient.updateUser({ name: values.name, phone: values.phone || null });
    if (error) {
      setStatus("error");
      return;
    }
    reset(values);
    setStatus("saved");
    router.refresh();
  }

  return (
    <SettingsSection title="Profile" description="Your name appears on receipts and print orders.">
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <FormField label="Full name" autoComplete="name" error={errors.name} {...register("name")} />
        <FormField
          label="Mobile number"
          type="tel"
          autoComplete="tel"
          hint="Used for delivery and pickup updates."
          error={errors.phone}
          {...register("phone")}
        />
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
