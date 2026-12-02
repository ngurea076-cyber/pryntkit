"use client";

import { Button } from "@pryntkit/ui/components/button";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError, apiFetch } from "@/lib/api";

/**
 * Starts a Paystack checkout. The price is decided by the server; the browser only receives the
 * Paystack payment page URL. Access is granted after the server verifies the payment.
 */
export function BuyButton({ endpoint, label, variant = "default" }: { endpoint: `/${string}`; label: string; variant?: "default" | "secondary" }) {
  const router = useRouter();
  const pathname = usePathname();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="grid gap-2">
      <Button
        size="lg"
        variant={variant}
        className="w-full"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            try {
              const { authorizationUrl } = await apiFetch<{ authorizationUrl: string }>(endpoint, { method: "POST" });
              // Only ever redirect to Paystack's checkout.
              const target = new URL(authorizationUrl);
              if (!target.hostname.endsWith("paystack.com") && !target.hostname.endsWith("paystack.co")) {
                throw new Error("Unexpected payment page");
              }
              window.location.assign(target.toString());
            } catch (e) {
              if (e instanceof ApiError && e.status === 401) {
                router.push(`/sign-in?next=${encodeURIComponent(pathname)}` as never);
                return;
              }
              setError(e instanceof Error ? e.message : "Couldn't start checkout");
            }
          })
        }
      >
        {label}
      </Button>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
      <p className="text-center text-xs text-muted-foreground">Secure payment by Paystack · M-Pesa and cards</p>
    </div>
  );
}
