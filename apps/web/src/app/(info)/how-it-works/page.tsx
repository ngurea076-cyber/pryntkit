import { Button } from "@pryntkit/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/info/info-page";

export const metadata: Metadata = {
  title: "How it works",
  description: "Choose a template, fill in a simple form, then download print-ready files or order printing in Kenya.",
};

const steps = [
  {
    title: "Choose a template",
    body: "Browse by category, size or occasion. Free templates are marked Free; premium templates show their price.",
  },
  {
    title: "Create your account",
    body: "A free account lets you save favorites, organise collections and keep your designs.",
  },
  {
    title: "Fill in the form",
    body: "Each template has a short form with only the parts you can change — text, dates, photos, colours or a QR code. The preview updates as you type.",
  },
  {
    title: "Download",
    body: "Download print-ready files at the correct size. Free templates can be downloaded at any time; premium templates include 7 days of editing and downloads.",
  },
  {
    title: "Or let us print it",
    body: "Choose a product, quantity and finish, approve a final proof, then pay. We print in Nairobi and deliver or prepare it for pickup.",
  },
];

export default function HowItWorksPage() {
  return (
    <InfoPage eyebrow="How it works" title="From template to print in five steps">
      <ol className="!ml-0 !list-none grid gap-8">
        {steps.map((s, i) => (
          <li key={s.title} className="!ml-0 grid grid-cols-[3rem_1fr] gap-4">
            <span className="text-sm font-medium tracking-[0.2em] text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
            <div>
              <h2 className="!mt-0">{s.title}</h2>
              <p className="mt-1">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="rounded-md bg-surface p-4 text-sm">
        Online customization, downloads and print ordering are being rolled out in stages. Browsing, favorites and
        collections are available now.
      </p>
      <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <Button asChild size="lg">
          <Link href="/templates">Browse Templates</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/faqs">Read the FAQs</Link>
        </Button>
      </div>
    </InfoPage>
  );
}
