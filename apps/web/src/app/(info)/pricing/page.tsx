import { Button } from "@pryntkit/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info/info-page";

export const metadata: Metadata = {
  title: "Pricing & access",
  description: "Free templates for every account, and premium templates with 7 days of editing and downloads per purchase.",
};

const plans = [
  {
    name: "Free templates",
    price: "KSh 0",
    points: ["Edit and download any time", "Saved designs kept in your account", "Requires a free account"],
  },
  {
    name: "Premium templates",
    price: "Priced per template",
    points: [
      "7 days of unlimited editing and downloads",
      "Saved designs remain after access ends",
      "Buy again any time to restore access",
    ],
  },
  {
    name: "Printing",
    price: "Quoted per order",
    points: [
      "Price depends on product, size, material, finish and quantity",
      "Lower unit prices for larger quantities",
      "Delivery fee shown before you pay",
    ],
  },
];

export default function PricingPage() {
  return (
    <InfoPage
      eyebrow="Pricing & access"
      title="Simple, upfront pricing"
      intro="Every price is shown in Kenya Shillings before you pay. No subscriptions."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {plans.map((p) => (
          <div key={p.name} className="grid content-start gap-3 rounded-md bg-surface p-6">
            <h2 className="!mt-0 !text-base">{p.name}</h2>
            <p className="text-2xl text-foreground">{p.price}</p>
            <ul className="!ml-0 !list-none !space-y-2 text-sm">
              {p.points.map((pt) => (
                <li key={pt} className="!ml-0">
                  {pt}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <h2>How premium access works</h2>
      <ul>
        <li>Each purchase gives you 7 days to edit and download that template as many times as you like.</li>
        <li>
          If you buy again while access is still active, the extra 7 days are added after your current access ends —
          you never lose days.
        </li>
        <li>
          When access ends, your saved designs stay in your account and you can still preview them. Editing, new
          downloads and new print orders need active access.
        </li>
        <li>Print orders you submit while access is active are completed even if access ends during production.</li>
      </ul>

      <h2>Bundles</h2>
      <p>Bundles group related templates (for example a wedding or business starter pack) at a lower combined price. The access period for each bundle is shown before checkout.</p>

      <h2>Payment</h2>
      <p>
        Payments are processed securely by Paystack, supporting M-Pesa and cards. Online checkout is being rolled out;
        see our <Link href="/refunds">Refund Policy</Link> for how refunds work.
      </p>

      <div className="mt-6 flex justify-center">
        <Button asChild size="lg">
          <Link href="/templates?access=free">Start with Free Templates</Link>
        </Button>
      </div>
    </InfoPage>
  );
}
