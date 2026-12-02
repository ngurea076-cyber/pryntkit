import type { Metadata } from "next";
import Link from "next/link";
import { FaqList, InfoPage } from "@/components/info/info-page";

export const metadata: Metadata = { title: "FAQs", description: "Answers to common questions about templates, access, downloads and printing." };

const faqs = [
  {
    q: "Do I need an account?",
    a: "You can browse without one. A free account is needed to save favorites and collections, customize templates and download files.",
  },
  {
    q: "What's the difference between free and premium templates?",
    a: "Free templates can be edited and downloaded at any time. Premium templates are bought individually and include 7 days of unlimited editing and downloads.",
  },
  {
    q: "What happens when my 7 days end?",
    a: "Your saved designs stay in your account and you can still preview them. To edit, download or order prints again, buy the template again — the new 7 days start immediately (or are added after your current access if it hasn't ended).",
  },
  {
    q: "Can I change anything on a template?",
    a: "Each template lets you change the parts that make it yours — such as names, dates, photos, colours and QR codes. Layout and artwork stay fixed so the result always looks professional.",
  },
  {
    q: "What file formats can I download?",
    a: "Print-ready PDF at the correct physical size, plus PNG/JPG for screens and SVG where supported. Multi-page designs download as a single PDF.",
  },
  {
    q: "Do you print outside Kenya?",
    a: "No. Printing and delivery are available within Kenya only. Digital downloads work anywhere.",
  },
  {
    q: "Can I print a free template with you?",
    a: "Yes, when free-template printing is enabled a small printing-access fee applies in addition to the print price.",
  },
  {
    q: "How do I pay?",
    a: "Payments are processed by Paystack (M-Pesa and cards). We never see or store your card details.",
  },
  {
    q: "Can I reorder a print job?",
    a: "Yes. Completed print orders can be reordered from your dashboard using the exact artwork you approved, at current prices — even after your editing access has ended. Changing the design needs active access.",
  },
  {
    q: "Is my information safe?",
    a: (
      <>
        Your designs and details are private to your account. Read the <Link href="/privacy">Privacy Policy</Link>.
      </>
    ),
  },
];

export default function FaqsPage() {
  return (
    <InfoPage eyebrow="Help" title="Frequently asked questions">
      <FaqList items={faqs} />
      <p className="mt-8 text-center">
        Still have a question? <Link href="/contact">Contact us</Link>.
      </p>
    </InfoPage>
  );
}
