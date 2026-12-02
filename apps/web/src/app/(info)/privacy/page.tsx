import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info/info-page";
import { formatLegalDate, site } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <InfoPage eyebrow="Legal" title="Privacy Policy" updated={formatLegalDate(site.legalUpdated)}>
      <p>
        This policy explains what personal data PryntKit collects, why, and your rights under the Kenya Data
        Protection Act, 2019.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account data:</strong> name, email address, optional phone number and your password (stored only as a secure hash).</li>
        <li><strong>Designs:</strong> the text, images and other content you add to templates.</li>
        <li><strong>Orders:</strong> purchases, print specifications, delivery address and order history.</li>
        <li><strong>Payments:</strong> payment references and status from Paystack. We never receive or store full card details.</li>
        <li><strong>Activity:</strong> favorites, collections and — if you leave it switched on — your recently viewed templates.</li>
        <li><strong>Security data:</strong> IP address, browser type and sign-in sessions, used to keep your account secure.</li>
        <li><strong>Messages:</strong> what you send us through the contact form or support tickets.</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To provide your account, designs, downloads and print orders (performance of a contract).</li>
        <li>To process payments, keep accounting records and meet tax obligations (legal obligation).</li>
        <li>To secure the service and prevent fraud (legitimate interest).</li>
        <li>To send reminders and offers — only where you have agreed, and you can opt out at any time (consent).</li>
      </ul>

      <h2>Who we share it with</h2>
      <p>
        Only service providers who help us run the platform — payment processing (Paystack), email delivery, secure file
        storage and delivery partners for print orders — and only what they need. We do not sell your personal data.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Account data and designs are kept while your account is active. If you delete your account, we delete your
        profile and designs, but keep order, payment and invoice records for as long as Kenyan tax and accounting law
        requires.
      </p>

      <h2>Your rights</h2>
      <ul>
        <li>Access, correct or delete your personal data.</li>
        <li>Object to or restrict certain processing, and withdraw consent for marketing.</li>
        <li>Turn off viewing history and clear it at any time in your dashboard.</li>
        <li>Delete your account from <Link href="/dashboard/settings">Account settings</Link>.</li>
        <li>Complain to the Office of the Data Protection Commissioner.</li>
      </ul>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit, files are stored privately and are only available through short-lived links, and
        staff access is limited by role and logged.
      </p>

      <h2>Contact</h2>
      <p>
        For privacy requests, <Link href="/contact">contact us</Link>
        {site.email ? <> or email <a href={`mailto:${site.email}`}>{site.email}</a></> : null}.
      </p>
    </InfoPage>
  );
}
