import { Button } from "@pryntkit/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info/info-page";

export const metadata: Metadata = { title: "Offers", description: "Current promotions on premium templates and bundles." };

interface Offer {
  id: string;
  name: string;
  description: string | null;
  label: string;
  scope: "ALL" | "TEMPLATES" | "CATEGORIES" | "BUNDLES";
  endsAt: string | null;
  minSubtotalCents: number;
  firstPurchaseOnly: boolean;
}

const API_URL = process.env.API_URL ?? "http://localhost:4000";
const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "long", timeZone: "Africa/Nairobi" });

const WHERE: Record<Offer["scope"], { text: string; href: string }> = {
  ALL: { text: "All premium templates and bundles", href: "/templates?access=premium" },
  TEMPLATES: { text: "Selected templates", href: "/templates?access=premium" },
  CATEGORIES: { text: "Selected categories", href: "/templates?access=premium" },
  BUNDLES: { text: "Bundles", href: "/bundles" },
};

export default async function OffersPage() {
  let offers: Offer[] = [];
  try {
    const res = await fetch(`${API_URL}/api/v1/offers`, { next: { revalidate: 30 } });
    if (res.ok) offers = ((await res.json()) as { data: Offer[] }).data;
  } catch {
    // Show the empty state if the API is unavailable.
  }

  return (
    <InfoPage eyebrow="Offers" title="Current offers" intro="Discounts are applied automatically at checkout — no code needed for these.">
      {offers.length === 0 ? (
        <div className="grid justify-items-center gap-4 rounded-md bg-surface py-14 text-center">
          <p>There are no offers running right now.</p>
          <Button asChild variant="secondary">
            <Link href="/templates?access=free">Browse free templates</Link>
          </Button>
        </div>
      ) : (
        <ul className="!ml-0 grid !list-none gap-4">
          {offers.map((o) => (
            <li key={o.id} className="!ml-0 grid gap-2 rounded-md bg-surface p-6">
              <p className="text-2xl text-foreground">{o.label}</p>
              <h2 className="!mt-0 !text-base">{o.name}</h2>
              {o.description && <p>{o.description}</p>}
              <p className="text-sm">
                Applies to: {WHERE[o.scope].text}
                {o.minSubtotalCents > 0 && ` · minimum KSh ${(o.minSubtotalCents / 100).toLocaleString("en-KE")}`}
                {o.firstPurchaseOnly && " · first purchase only"}
                {o.endsAt && ` · ends ${dateFormat.format(new Date(o.endsAt))}`}
              </p>
              <Link href={WHERE[o.scope].href as never} className="text-sm font-medium">
                Shop the offer →
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs">One promotion per purchase. Offers can&apos;t be combined with coupon codes.</p>
    </InfoPage>
  );
}
