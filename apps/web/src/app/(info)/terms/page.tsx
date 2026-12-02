import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info/info-page";
import { formatLegalDate, site } from "@/lib/site";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <InfoPage eyebrow="Legal" title="Terms of Service" updated={formatLegalDate(site.legalUpdated)}>
      <p>
        These terms govern your use of PryntKit&apos;s website, templates, downloads and printing services. By
        creating an account or placing an order you agree to them.
      </p>

      <h2>1. Accounts</h2>
      <ul>
        <li>You must give accurate information and keep your password secure.</li>
        <li>You are responsible for activity on your account. Tell us promptly if you suspect unauthorised use.</li>
        <li>We may suspend accounts used for fraud, abuse or in breach of these terms.</li>
      </ul>

      <h2>2. Templates and licence</h2>
      <ul>
        <li>
          Templates remain the property of PryntKit. When you customize a template you receive a non-exclusive
          licence to use the finished design for your own personal or business purposes.
        </li>
        <li>
          You may not resell, redistribute or share templates or template files themselves, or offer them as templates
          on other platforms.
        </li>
        <li>You are responsible for the content you add (text, photos, logos, QR destinations) and must have the right to use it.</li>
      </ul>

      <h2>3. Premium access</h2>
      <ul>
        <li>Each premium purchase gives 7 days of editing and downloading for that template.</li>
        <li>Buying again while access is active extends it by 7 days from the current expiry.</li>
        <li>After access ends, saved designs remain available for preview; editing, new downloads and new print orders require renewed access.</li>
        <li>Access is granted only after payment is confirmed by our payment provider.</li>
      </ul>

      <h2>4. Printing orders</h2>
      <ul>
        <li>Printing and delivery are available within Kenya only.</li>
        <li>We print the artwork exactly as shown on the proof you approve. Please check spelling, dates and contact details carefully.</li>
        <li>Production and delivery dates shown are estimates unless we expressly guarantee a date.</li>
        <li>Minor colour differences between screens and print are normal and are not a defect.</li>
        <li>Quotations are valid only until the expiry shown on them; prices are recalculated after that.</li>
      </ul>

      <h2>5. Payments</h2>
      <p>
        Prices are in Kenya Shillings. Payments are processed by Paystack; we do not store card details. Refunds are
        handled under our <Link href="/refunds">Refund Policy</Link>.
      </p>

      <h2>6. Acceptable use</h2>
      <p>
        You may not use the service to create unlawful, defamatory, hateful or infringing material, to attempt to access
        other users&apos; data, or to interfere with the service. We may refuse to print content that breaches these terms.
      </p>

      <h2>7. Liability</h2>
      <p>
        To the extent permitted by Kenyan law, our liability for any order is limited to the amount you paid for it. Nothing
        in these terms limits rights you have under the Consumer Protection Act, 2012.
      </p>

      <h2>8. Changes and law</h2>
      <p>
        We may update these terms and will show the date of the latest version on this page. These terms are governed by the
        laws of Kenya. Questions? <Link href="/contact">Contact us</Link>.
      </p>
    </InfoPage>
  );
}
