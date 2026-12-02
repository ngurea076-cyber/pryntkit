import type { Metadata } from "next";
import Link from "next/link";
import { PrintQuoteWizard } from "@/components/printing/print-quote-wizard";
import { getSession } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Printing",
  description: "Get posters, flyers, business cards, invitations, banners and more printed in Nairobi. Choose your item, size and quantity for an instant estimate.",
  alternates: { canonical: "/printing" },
};

/** Printing: price list (one product or a bundle) → quantity & design → quote (send it, or WhatsApp for a custom quote). */
export default async function PrintingPage() {
  const [session, catalog] = await Promise.all([getSession(), getSetting("print.catalog")]);
  return (
    <div className="mx-auto grid max-w-[1100px] gap-10 px-4 py-12 sm:px-8 sm:py-16">
      <header className="grid justify-items-center gap-4 text-center">
        <span className="rounded-full bg-secondary px-4 py-1.5 text-xs font-medium text-primary">Printing</span>
        <h1 className="max-w-3xl text-[36px] leading-[1.1] font-medium tracking-tight sm:text-5xl">
          Get Your Designs <span className="text-primary">Printed</span>
        </h1>
        <p className="max-w-xl text-[15px] text-muted-foreground">
          Three quick steps to a quotation. Printed in Nairobi, delivered across Kenya or ready for pickup.
        </p>
      </header>

      <PrintQuoteWizard catalog={catalog} defaults={session ? { name: session.user.name, email: session.user.email } : undefined} whatsapp={site.whatsapp} />

      <p className="text-center text-sm text-muted-foreground">
        Questions about delivery?{" "}
        <Link href="/delivery" className="font-medium text-primary hover:underline">
          See delivery &amp; pickup
        </Link>
      </p>
    </div>
  );
}
