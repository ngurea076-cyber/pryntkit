"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { useQuery } from "@tanstack/react-query";
import { Tag } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError, apiFetch } from "@/lib/api";

interface Quote {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  campaign: { id: string; name: string; label: string; code: string | null } | null;
  codeError: string | null;
}

const kes = (cents: number) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(cents / 100);

/**
 * Price box with offers and coupon codes. Prices and discounts always come from the server
 * (POST /campaigns/validate); checkout repeats the same calculation server-side.
 */
export function PurchaseBox({
  kind,
  id,
  verb,
  accessNote,
}: {
  kind: "template" | "bundle";
  id: string;
  verb: string;
  accessNote: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [codeInput, setCodeInput] = useState("");
  const [code, setCode] = useState<string | undefined>(undefined);
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const quote = useQuery({
    queryKey: ["quote", kind, id, code ?? ""],
    queryFn: () =>
      apiFetch<Quote>("/campaigns/validate", {
        method: "POST",
        body: JSON.stringify({ [kind === "template" ? "templateId" : "bundleId"]: id, code }),
      }),
  });
  const q = quote.data;
  const endpoint = kind === "template" ? `/checkout/templates/${id}` : `/checkout/bundles/${id}`;

  function checkout() {
    startTransition(async () => {
      setError(null);
      try {
        const { authorizationUrl } = await apiFetch<{ authorizationUrl: string }>(endpoint as `/${string}`, {
          method: "POST",
          body: JSON.stringify({ ...(q?.campaign?.code ? { code: q.campaign.code } : {}), next: pathname }),
        });
        const target = new URL(authorizationUrl);
        if (!target.hostname.endsWith("paystack.com") && !target.hostname.endsWith("paystack.co")) throw new Error("Unexpected payment page");
        window.location.assign(target.toString());
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.push(`/sign-in?next=${encodeURIComponent(pathname)}` as never);
          return;
        }
        setError(e instanceof Error ? e.message : "Couldn't start checkout");
      }
    });
  }

  return (
    <div className="grid gap-3">
      {q && (
        <div className="grid gap-1 rounded-md bg-surface px-4 py-3 text-sm">
          {q.discountCents > 0 ? (
            <>
              <div className="flex justify-between text-muted-foreground">
                <span>Price</span>
                <span className="line-through tabular-nums">{kes(q.subtotalCents)}</span>
              </div>
              <div className="flex justify-between text-success">
                <span className="flex items-center gap-1">
                  <Tag className="size-3.5" aria-hidden /> {q.campaign?.name} ({q.campaign?.label})
                </span>
                <span className="tabular-nums">−{kes(q.discountCents)}</span>
              </div>
            </>
          ) : null}
          <div className="flex justify-between font-medium">
            <span>Total</span>
            <span className="tabular-nums">{kes(q.totalCents)}</span>
          </div>
        </div>
      )}

      {showCode ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setCode(codeInput.trim() || undefined);
          }}
        >
          <Input aria-label="Coupon code" placeholder="Coupon code" value={codeInput} maxLength={30} onChange={(e) => setCodeInput(e.target.value.toUpperCase())} />
          <Button type="submit" variant="secondary" disabled={!codeInput.trim()}>
            Apply
          </Button>
        </form>
      ) : (
        <button type="button" onClick={() => setShowCode(true)} className="justify-self-start text-sm underline underline-offset-4">
          Have a coupon code?
        </button>
      )}
      {q?.codeError && <p className="text-sm text-destructive">{q.codeError}</p>}

      <Button size="lg" className="w-full" loading={pending || quote.isPending} disabled={!q || !!q.codeError} onClick={checkout}>
        {verb} — {q ? kes(q.totalCents) : "…"}
      </Button>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
      <p className="text-center text-xs text-muted-foreground">{accessNote} · Secure payment by Paystack (M-Pesa and cards)</p>
    </div>
  );
}
