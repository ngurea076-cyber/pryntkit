import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info/info-page";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Delivery & pickup",
  description: "Delivery across Kenya or collection from our Nairobi studio with a secure pickup code.",
};

export default function DeliveryPage() {
  return (
    <InfoPage eyebrow="Delivery & pickup" title="Getting your prints to you" intro="We deliver within Kenya only.">
      <h2>Delivery</h2>
      <ul>
        <li>Delivery fees depend on your delivery zone and are shown at checkout before you pay.</li>
        <li>
          You&apos;ll see an estimated production date and delivery window before checkout. These are estimates based
          on our working days, current production queue and your zone — not guaranteed dates.
        </li>
        <li>Working days follow the Kenyan business calendar; public holidays are excluded.</li>
        <li>We&apos;ll notify you when your order is dispatched.</li>
      </ul>

      <h2>Pickup</h2>
      <ul>
        <li>When your order is ready you receive a one-time pickup code.</li>
        <li>Show the code at the pickup counter. Staff verify it before handing over your order.</li>
        <li>Keep your code private — anyone with it can collect the order. If you lose it, request a new one from your dashboard; the old code stops working.</li>
      </ul>
      {(site.address || site.hours) && (
        <p className="rounded-md bg-surface p-4">
          {site.address && (
            <>
              <strong>Pickup location:</strong> {site.address}
              <br />
            </>
          )}
          {site.hours && (
            <>
              <strong>Hours:</strong> {site.hours}
            </>
          )}
        </p>
      )}

      <h2>Problems with an order</h2>
      <p>
        If something arrives damaged or doesn&apos;t match your approved proof, <Link href="/contact">contact us</Link>{" "}
        within 3 days of receiving it. See the <Link href="/refunds">Refund Policy</Link>.
      </p>
    </InfoPage>
  );
}
