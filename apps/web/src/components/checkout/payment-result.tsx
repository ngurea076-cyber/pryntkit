"use client";

import { Button } from "@pryntkit/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

interface VerifyResult {
  status: "paid" | "pending" | "failed";
  orderId: string;
  items: { description: string; templateSlug: string | null; bundleSlug: string | null }[];
}

export function PaymentResult({ reference }: { reference: string }) {
  const valid = /^[A-Za-z0-9_.=-]{6,100}$/.test(reference);
  const query = useQuery({
    queryKey: ["verify-payment", reference],
    queryFn: () => apiFetch<VerifyResult>("/payments/verify", { method: "POST", body: JSON.stringify({ reference }) }),
    enabled: valid,
    // M-Pesa confirmations can take a little while: keep checking while pending (up to ~2 minutes).
    refetchInterval: (q) => (q.state.data?.status === "pending" && q.state.dataUpdateCount < 24 ? 5000 : false),
    retry: 1,
  });

  if (!valid) return <Result icon={XCircle} title="Missing payment reference" body="Open this page from the payment confirmation link." />;
  if (query.isPending) return <Result icon={Loader2} spin title="Confirming your payment…" body="This usually takes a few seconds." />;
  if (query.isError) return <Result icon={XCircle} title="We couldn't confirm the payment" body={query.error.message} retry={() => void query.refetch()} />;

  const { status, items } = query.data;
  const first = items[0];
  const continueHref = first?.templateSlug ? `/templates/${first.templateSlug}` : first?.bundleSlug ? `/bundles/${first.bundleSlug}` : "/dashboard/purchases";

  if (status === "paid") {
    return (
      <Result icon={CheckCircle2} tone="success" title="Payment confirmed" body={`${items.map((i) => i.description).join(", ")}. Your access is active now.`}>
        <Button asChild size="lg" className="w-full">
          <Link href={continueHref as never}>Start customizing</Link>
        </Button>
        <Button asChild variant="secondary" className="w-full">
          <Link href="/dashboard/payments">View receipt</Link>
        </Button>
      </Result>
    );
  }
  if (status === "pending") {
    return (
      <Result
        icon={Clock}
        title="Waiting for confirmation"
        body="If you paid with M-Pesa, approve the prompt on your phone. This page updates automatically, and access is granted as soon as Paystack confirms."
        retry={() => void query.refetch()}
      />
    );
  }
  return (
    <Result icon={XCircle} title="Payment not completed" body="No money was taken for access that wasn't granted. You can try again.">
      <Button asChild size="lg" className="w-full">
        <Link href={continueHref as never}>Try again</Link>
      </Button>
    </Result>
  );
}

function Result({
  icon: Icon,
  title,
  body,
  tone,
  spin,
  retry,
  children,
}: {
  icon: typeof CheckCircle2;
  title: string;
  body: string;
  tone?: "success";
  spin?: boolean;
  retry?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-4 text-center" aria-live="polite">
      <Icon className={`size-10 ${tone === "success" ? "text-success" : "text-muted-foreground"} ${spin ? "animate-spin" : ""}`} aria-hidden />
      <h1 className="text-[28px] font-medium">{title}</h1>
      <p className="text-sm text-muted-foreground">{body}</p>
      <div className="grid w-full gap-3">{children}</div>
      {retry && (
        <Button variant="link" onClick={retry}>
          Check again
        </Button>
      )}
    </div>
  );
}
