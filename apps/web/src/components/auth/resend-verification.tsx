"use client";

import { Button } from "@pryntkit/ui/components/button";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function ResendVerificationButton({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function resend() {
    setState("sending");
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/dashboard?verified=1" });
    setState(error ? "error" : "sent");
  }

  if (state === "sent") return <p className="text-sm text-success">A new verification link has been sent.</p>;
  return (
    <div className="grid gap-2">
      <Button variant="outline" loading={state === "sending"} onClick={() => void resend()}>
        Resend verification email
      </Button>
      {state === "error" && (
        <p className="text-sm text-destructive">Couldn&apos;t send the email. Please wait a few minutes and try again.</p>
      )}
    </div>
  );
}
