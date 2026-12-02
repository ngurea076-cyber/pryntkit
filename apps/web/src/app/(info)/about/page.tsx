import { Button } from "@pryntkit/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info/info-page";

export const metadata: Metadata = {
  title: "About",
  description: "PryntKit makes professional, print-ready design simple for businesses, churches, schools and families in Kenya.",
};

export default function AboutPage() {
  return (
    <InfoPage
      eyebrow="About"
      title="Good design, made simple"
      intro="Print-ready design kits for everyone. We make professional, print-ready design accessible to every business, church, school and family in Kenya."
    >
      <h2>Why we exist</h2>
      <p>
        Getting a poster, a business card or a wedding invitation designed shouldn&apos;t take days of back-and-forth.
        PryntKit gives you professionally designed templates that you finish yourself in minutes — by filling in a
        simple form, not by learning design software.
      </p>
      <h2>What we do</h2>
      <ul>
        <li>
          <strong>Templates</strong> for posters, flyers, business cards, invitations, certificates, menus, banners,
          event passes and social media.
        </li>
        <li>
          <strong>Simple customization</strong> — change only what matters: names, dates, photos, colours and QR codes.
          The layout stays professional.
        </li>
        <li>
          <strong>Print-ready files</strong> at the correct physical size, with bleed for professional printing.
        </li>
        <li>
          <strong>Printing in Nairobi</strong> with delivery across Kenya or pickup.
        </li>
      </ul>
      <h2>How we work</h2>
      <p>
        Every template is designed in-house and checked for print quality. Your designs and personal information stay
        private — see our <Link href="/privacy">Privacy Policy</Link>.
      </p>
      <div className="mt-8 flex justify-center">
        <Button asChild size="lg">
          <Link href="/templates">Browse Templates</Link>
        </Button>
      </div>
    </InfoPage>
  );
}
