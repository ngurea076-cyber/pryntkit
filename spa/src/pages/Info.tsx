import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@pryntkit/ui/components/button";
import { ContactForm } from "@/components/info/contact-form";
import { FaqList, InfoPage } from "@/components/info/info-page";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatLegalDate, site } from "@/lib/site";

export function About() {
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
        {/* PHASE 2 (printing):
        <li>
          <strong>Printing in Nairobi</strong> with delivery across Kenya or pickup.
        </li> */}
      </ul>
      <h2>How we work</h2>
      <p>
        Every template is designed in-house and checked for print quality. Your designs and personal information stay
        private — see our <Link to="/privacy">Privacy Policy</Link>.
      </p>
      <div className="mt-8 flex justify-center">
        <Button asChild size="lg">
          <Link to="/templates">Browse Templates</Link>
        </Button>
      </div>
    </InfoPage>
  );
}

const howItWorksSteps = [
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
  // PHASE 2 (printing): restore this step and the "five steps" title below.
  // {
  //   title: "Or let us print it",
  //   body: "Choose a product, quantity and finish, approve a final proof, then pay. We print in Nairobi and deliver or prepare it for pickup.",
  // },
];

export function HowItWorks() {
  return (
    <InfoPage eyebrow="How it works" title="From template to download in four steps">
      <ol className="!ml-0 !list-none grid gap-8">
        {howItWorksSteps.map((s, i) => (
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
        Online customization and downloads are being rolled out in stages. Browsing, favorites and
        collections are available now.
      </p>
      <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <Button asChild size="lg">
          <Link to="/templates">Browse Templates</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link to="/faqs">Read the FAQs</Link>
        </Button>
      </div>
    </InfoPage>
  );
}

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
  // PHASE 2 (printing):
  // {
  //   name: "Printing",
  //   price: "Quoted per order",
  //   points: [
  //     "Price depends on product, size, material, finish and quantity",
  //     "Lower unit prices for larger quantities",
  //     "Delivery fee shown before you pay",
  //   ],
  // },
];

export function Pricing() {
  return (
    <InfoPage
      eyebrow="Pricing & access"
      title="Simple, upfront pricing"
      intro="Every price is shown in Kenya Shillings before you pay. No subscriptions."
    >
      <div className="grid gap-4 sm:grid-cols-2">{/* PHASE 2 (printing): back to sm:grid-cols-3 with the Printing plan */}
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
          downloads need active access. {/* PHASE 2 (printing): "Editing, new downloads and new print orders need active access." */}
        </li>
        {/* PHASE 2 (printing): <li>Print orders you submit while access is active are completed even if access ends during production.</li> */}
      </ul>

      <h2>Bundles</h2>
      <p>Bundles group related templates (for example a wedding or business starter pack) at a lower combined price. The access period for each bundle is shown before checkout.</p>

      <h2>Payment</h2>
      <p>
        Payments are processed securely by Paystack using the payment methods available at checkout. See our <Link to="/refunds">Refund Policy</Link> for how refunds work.
      </p>

      <div className="mt-6 flex justify-center">
        <Button asChild size="lg">
          <Link to="/templates?access=free">Start with Free Templates</Link>
        </Button>
      </div>
    </InfoPage>
  );
}

export function Delivery() {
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
        If something arrives damaged or doesn&apos;t match your approved proof, <Link to="/contact">contact us</Link>{" "}
        within 3 days of receiving it. See the <Link to="/refunds">Refund Policy</Link>.
      </p>
    </InfoPage>
  );
}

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
    a: "Your saved designs stay in your account and you can still preview them. To edit or download again, buy the template again — the new 7 days start immediately (or are added after your current access if it hasn't ended).",
  },
  {
    q: "Can I change anything on a template?",
    a: "Each template lets you change the parts that make it yours — such as names, dates, photos, colours and QR codes. Layout and artwork stay fixed so the result always looks professional.",
  },
  {
    q: "What file formats can I download?",
    a: "Print-ready PDF at the correct physical size, plus PNG/JPG for screens and SVG where supported. Multi-page designs download as a single PDF.",
  },
  // PHASE 2 (printing):
  // {
  //   q: "Do you print outside Kenya?",
  //   a: "No. Printing and delivery are available within Kenya only. Digital downloads work anywhere.",
  // },
  // {
  //   q: "Can I print a free template with you?",
  //   a: "Yes, when free-template printing is enabled a small printing-access fee applies in addition to the print price.",
  // },
  {
    q: "How do I pay?",
    a: "Payments are processed by Paystack (M-Pesa and cards). We never see or store your card details.",
  },
  // PHASE 2 (printing):
  // {
  //   q: "Can I reorder a print job?",
  //   a: "Yes. Completed print orders can be reordered from your dashboard using the exact artwork you approved, at current prices — even after your editing access has ended. Changing the design needs active access.",
  // },
  {
    q: "Is my information safe?",
    a: (
      <>
        Your designs and details are private to your account. Read the <Link to="/privacy">Privacy Policy</Link>.
      </>
    ),
  },
];

export function Faqs() {
  return (
    <InfoPage eyebrow="Help" title="Frequently asked questions">
      <FaqList items={faqs} />
      <p className="mt-8 text-center">
        Still have a question? <Link to="/contact">Contact us</Link>.
      </p>
    </InfoPage>
  );
}

export function Terms() {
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
        handled under our <Link to="/refunds">Refund Policy</Link>.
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
        laws of Kenya. Questions? <Link to="/contact">Contact us</Link>.
      </p>
    </InfoPage>
  );
}

export function Privacy() {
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
        <li>Delete your account from <Link to="/dashboard/settings">Account settings</Link>.</li>
        <li>Complain to the Office of the Data Protection Commissioner.</li>
      </ul>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit, files are stored privately and are only available through short-lived links, and
        staff access is limited by role and logged.
      </p>

      <h2>Contact</h2>
      <p>
        For privacy requests, <Link to="/contact">contact us</Link>
        {site.email ? <> or email <a href={`mailto:${site.email}`}>{site.email}</a></> : null}.
      </p>
    </InfoPage>
  );
}

export function Refunds() {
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
        <Link to="/contact?topic=payments">Contact us</Link> with your order reference and a short description. Your
        statutory rights under Kenyan consumer law are not affected.
      </p>
    </InfoPage>
  );
}

const CONTACT_TOPICS = ["general", "templates", "printing", "payments", "partnerships", "other"] as const;

export function Contact() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const topic = params.get("topic") ?? undefined;
  const initialTopic = CONTACT_TOPICS.find((t) => t === topic) ?? "general";
  const paymentReference = params.get("reference")?.slice(0, 120);
  const paymentAmount = params.get("amount")?.slice(0, 20);
  const paymentCurrency = params.get("currency")?.slice(0, 3);
  const paymentStatus = params.get("status")?.slice(0, 30);
  const initialMessage = paymentReference
    ? [
        "Please reconcile my Paystack payment. I completed the payment but my PryntKit access has not appeared yet.",
        `Paystack reference: ${paymentReference}`,
        paymentAmount && paymentCurrency ? `Amount: ${paymentCurrency} ${(Number(paymentAmount) / 100).toFixed(2)}` : null,
        `Payment status shown: ${paymentStatus || "pending"}`,
        "I can provide my Paystack receipt or payment prompt confirmation if needed.",
      ].filter(Boolean).join("\n")
    : undefined;

  return (
    <InfoPage eyebrow="Contact" title="Get in touch" intro="Questions about templates or an order? We usually reply within one working day.">
      {(site.email || site.phone || site.whatsapp || site.address) && (
        <dl className="grid gap-4 rounded-md bg-surface p-6 text-sm sm:grid-cols-2">
          {site.email && (
            <div>
              <dt className="text-muted-foreground">Email</dt>
              <dd>
                <a href={`mailto:${site.email}`}>{site.email}</a>
              </dd>
            </div>
          )}
          {site.phone && (
            <div>
              <dt className="text-muted-foreground">Phone</dt>
              <dd>
                <a href={`tel:${site.phone.replace(/\s/g, "")}`}>{site.phone}</a>
              </dd>
            </div>
          )}
          {site.whatsapp && (
            <div>
              <dt className="text-muted-foreground">WhatsApp</dt>
              <dd>
                <a href={`https://wa.me/${site.whatsapp.replace(/\D/g, "")}`} rel="noopener noreferrer" target="_blank">
                  {site.whatsapp}
                </a>
              </dd>
            </div>
          )}
          {site.address && (
            <div>
              <dt className="text-muted-foreground">Studio</dt>
              <dd className="text-foreground">{site.address}</dd>
            </div>
          )}
        </dl>
      )}
      <ContactForm
        initialTopic={initialTopic}
        initialMessage={initialMessage}
        defaults={user ? { name: user.name, email: user.email } : undefined}
      />
    </InfoPage>
  );
}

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

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "long", timeZone: "Africa/Nairobi" });

const WHERE: Record<Offer["scope"], { text: string; href: string }> = {
  ALL: { text: "All premium templates and bundles", href: "/templates?access=premium" },
  TEMPLATES: { text: "Selected templates", href: "/templates?access=premium" },
  CATEGORIES: { text: "Selected categories", href: "/templates?access=premium" },
  BUNDLES: { text: "Bundles", href: "/bundles" },
};

export function Offers() {
  const [offers, setOffers] = useState<Offer[]>([]);

  useEffect(() => {
    api.get<{ data: Offer[] }>("/offers").then((r) => setOffers(r.data)).catch(() => {});
  }, []);

  return (
    <InfoPage eyebrow="Offers" title="Current offers" intro="Discounts are applied automatically at checkout — no code needed for these.">
      {offers.length === 0 ? (
        <div className="grid justify-items-center gap-4 rounded-md bg-surface py-14 text-center">
          <p>There are no offers running right now.</p>
          <Button asChild variant="secondary">
            <Link to="/templates?access=free">Browse free templates</Link>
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
              <Link to={WHERE[o.scope].href} className="text-sm font-medium">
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
