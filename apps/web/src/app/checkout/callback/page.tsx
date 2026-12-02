import type { Metadata } from "next";
import { PaymentResult } from "@/components/checkout/payment-result";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Payment", robots: { index: false } };

/** Paystack redirects here with ?reference=…; the server verifies the payment before showing success. */
export default async function CheckoutCallbackPage({ searchParams }: { searchParams: Promise<{ reference?: string; trxref?: string }> }) {
  const params = await searchParams;
  const reference = params.reference ?? params.trxref ?? "";
  await requireSession(`/checkout/callback?reference=${encodeURIComponent(reference)}`);
  return (
    <div className="mx-auto max-w-md px-5 py-20">
      <PaymentResult reference={reference} />
    </div>
  );
}
