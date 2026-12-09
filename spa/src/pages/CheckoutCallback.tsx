import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, CircleAlert, LoaderCircle } from "lucide-react";
import { Button } from "@pryntkit/ui/components/button";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { paymentReconciliationPath } from "@/lib/payments";
import { safeRedirectPath } from "@/lib/safe-redirect";

type PaymentResult = { status: string; orderStatus: string };

/** Verify Paystack's redirect reference on the server before showing a paid state. */
export function CheckoutCallback() {
  const [params] = useSearchParams();
  const reference = params.get("reference") ?? params.get("trxref");
  const next = safeRedirectPath(params.get("next") ?? undefined, "/dashboard/purchases");
  const { user, loading: authLoading } = useAuth();
  const [result, setResult] = useState<PaymentResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!reference || authLoading || !user) return;
    let current = true;
    setError(null);
    setResult(null);
    api.post<PaymentResult>("/payments/verify", { reference })
      .then((value) => { if (current) setResult(value); })
      .catch((e: unknown) => { if (current) setError(e instanceof Error ? e.message : "Could not verify this payment."); });
    return () => { current = false; };
  }, [reference, authLoading, user, attempt]);

  useEffect(() => {
    if (!reference || authLoading || !user || !result || error || attempt >= 12) return;
    if (["SUCCESS", "FAILED", "ABANDONED", "CANCELLED"].includes(result.status)) return;
    const timer = window.setTimeout(() => setAttempt((n) => n + 1), 5000);
    return () => window.clearTimeout(timer);
  }, [reference, authLoading, user, result, error, attempt]);

  const retry = () => setAttempt((n) => n + 1);
  const returnPath = reference ? `/checkout/callback?reference=${encodeURIComponent(reference)}` : "/checkout/callback";

  return (
    <main className="mx-auto grid min-h-[60vh] w-full max-w-xl content-center justify-items-center gap-5 px-4 py-16 text-center">
      {!reference ? (
        <>
          <CircleAlert className="size-10 text-muted-foreground" aria-hidden />
          <h1 className="text-2xl font-semibold">No payment reference found</h1>
          <p className="text-sm text-muted-foreground">Return to the template and start checkout again.</p>
          <Button asChild variant="outline"><Link to="/templates">Browse templates</Link></Button>
        </>
      ) : authLoading ? (
        <><LoaderCircle className="size-8 animate-spin text-primary-text" aria-hidden /><p className="text-sm text-muted-foreground">Checking your account…</p></>
      ) : !user ? (
        <>
          <CircleAlert className="size-10 text-muted-foreground" aria-hidden />
          <h1 className="text-2xl font-semibold">Sign in to confirm your payment</h1>
          <p className="text-sm text-muted-foreground">Your payment reference is saved. Sign in with the account used for checkout to verify it.</p>
          <Button asChild><Link to={`/sign-in?next=${encodeURIComponent(returnPath)}`}>Sign in</Link></Button>
        </>
      ) : error ? (
        <>
          <CircleAlert className="size-10 text-destructive" aria-hidden />
          <h1 className="text-2xl font-semibold">We couldn’t verify the payment yet</h1>
          <p role="alert" className="text-sm text-muted-foreground">{error}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={retry}>Try again</Button>
            <Button asChild variant="outline"><Link to="/dashboard/payments">Payment history</Link></Button>
          </div>
          <p className="max-w-md text-sm text-muted-foreground">If Paystack confirmed or charged your payment, send us the reference and we can reconcile it.</p>
          <Button asChild variant="outline"><Link to={paymentReconciliationPath({ reference, status: "verification error" })}>Send payment for reconciliation</Link></Button>
        </>
      ) : !result ? (
        <><LoaderCircle className="size-8 animate-spin text-primary-text" aria-hidden /><p className="text-sm text-muted-foreground">Verifying your payment securely…</p></>
      ) : result.status === "SUCCESS" ? (
        <>
          <CheckCircle2 className="size-12 text-success" aria-hidden />
          <h1 className="text-2xl font-semibold">Payment confirmed</h1>
          <p className="text-sm text-muted-foreground">Your purchase is ready. You can now open the template and continue your design.</p>
          <Button asChild><Link to={next}>{next.startsWith("/shared/") ? "Open invited design" : next === "/dashboard/purchases" ? "View purchases" : "Continue designing"}</Link></Button>
        </>
      ) : ["FAILED", "ABANDONED", "CANCELLED"].includes(result.status) ? (
        <>
          <CircleAlert className="size-10 text-destructive" aria-hidden />
          <h1 className="text-2xl font-semibold">Payment was not completed</h1>
          <p className="text-sm text-muted-foreground">No access was granted. You can try the purchase again from the template page.</p>
          <Button asChild variant="outline"><Link to="/dashboard/payments">Payment history</Link></Button>
        </>
      ) : (
        <>
          <CircleAlert className="size-10 text-warning" aria-hidden />
          <h1 className="text-2xl font-semibold">Payment is still processing</h1>
          <p className="text-sm text-muted-foreground">We have not received confirmation yet. If you approved an M-PESA prompt, allow a moment while we check again automatically. If you close this page, Paystack's webhook can still update your purchase. You can also check it in Payment history.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={retry}>{attempt >= 12 ? "Check again" : "Check now"}</Button>
            <Button asChild variant="outline"><Link to="/dashboard/payments">Payment history</Link></Button>
          </div>
          <Button asChild variant="outline"><Link to={paymentReconciliationPath({ reference, status: result.status })}>Send payment for reconciliation</Link></Button>
        </>
      )}
    </main>
  );
}
