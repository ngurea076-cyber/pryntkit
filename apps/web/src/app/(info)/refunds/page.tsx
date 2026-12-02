import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info/info-page";
import { formatLegalDate, site } from "@/lib/site";

export const metadata: Metadata = { title: "Refund Policy" };

export default function RefundsPage() {
  return (
    <InfoPage eyebrow="Legal" title="Refund Policy" updated={formatLegalDate(site.legalUpdated)}>
      <h2>Digital templates</h2>
      <ul>
        <li>
          Because premium templates are delivered instantly, purchases are generally non-refundable once you have
          downloaded a file.
        </li>
        <li>
          If a template is faulty (for example it will not open, export or print correctly) and we can&apos;t fix it, we
          will refund you in full.
        </li>
        <li>If you were charged but access was not granted, we will grant access or refund you.</li>
        <li>Duplicate charges for the same purchase are always refunded.</li>
      </ul>

      <h2>Printing orders</h2>
      <ul>
        <li>You can cancel for a full refund before your order enters production.</li>
        <li>
          If prints are damaged, defective or don&apos;t match the proof you approved, tell us within 3 days of
          receiving them with photos. We will reprint or refund.
        </li>
        <li>We can&apos;t refund errors that appear on the proof you approved (such as spelling mistakes or wrong dates).</li>
        <li>Delivery fees are refunded when the problem was ours.</li>
      </ul>

      <h2>How refunds are paid</h2>
      <p>
        Approved refunds are returned to the original payment method (M-Pesa or card) through Paystack. Timing depends
        on your bank or mobile-money provider.
      </p>

      <h2>Requesting a refund</h2>
      <p>
        <Link href="/contact?topic=payments">Contact us</Link> with your order reference and a short description. Your
        statutory rights under Kenyan consumer law are not affected.
      </p>
    </InfoPage>
  );
}
