export function paymentReconciliationPath(input: {
  reference: string;
  amountCents?: number;
  currency?: string;
  status?: string;
}): string {
  const params = new URLSearchParams({ topic: "payments", reference: input.reference });
  if (input.amountCents !== undefined) params.set("amount", String(input.amountCents));
  if (input.currency) params.set("currency", input.currency);
  if (input.status) params.set("status", input.status);
  return `/contact?${params.toString()}`;
}
