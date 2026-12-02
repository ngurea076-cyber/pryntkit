/**
 * Search copy: page titles, descriptions and on-page text written around what Kenyan buyers
 * actually search for ("business card printing Nairobi", "ruracio invitation card", …).
 * Claims stay factual: nothing here promises prices, turnaround times or locations we don't offer.
 */

export const SITE_NAME = "PryntKit";

export const siteUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const DEFAULT_TITLE = "Editable Design Templates for Posters, Cards & Invitations";
export const DEFAULT_DESCRIPTION =
  "Professionally designed poster, flyer, business card, invitation, certificate and social media templates. Personalize them online in minutes and download print-ready files. No design skills needed.";

export const SITE_KEYWORDS = [
  "design templates Kenya",
  "printing services Nairobi",
  "poster design Kenya",
  "flyer design",
  "business card printing Nairobi",
  "wedding invitation cards Kenya",
  "certificate templates",
  "roll-up banner printing",
  "printable templates",
  "print-ready PDF",
];

export interface CategorySeo {
  /** <title> (the site name is appended by the layout). */
  title: string;
  h1: string;
  description: string;
  keywords: string[];
  /** Short paragraphs shown under the template grid. */
  intro: string[];
  faqs: { q: string; a: string }[];
}

const SHARED_FAQS = {
  edit: { q: "Do I need design software?", a: "No. Pick a template, fill in a simple form with your text, dates, colours, photo or QR code, and the preview updates as you type. Everything works in the browser, on a phone or a computer." },
  print: { q: "Can you print it for me?", a: "Yes. After customizing, choose printing at checkout. We print in Nairobi and you can pick up or have it delivered within Kenya." },
  file: { q: "What file do I get?", a: "A print-ready PDF at the exact paper size (with bleed for professional printing), plus PNG or JPG for sharing on WhatsApp and social media." },
};

export const CATEGORY_SEO: Record<string, CategorySeo> = {
  posters: {
    title: "Poster Templates: Church, Event & Sale Posters | Print in Nairobi",
    h1: "Poster templates",
    description:
      "Editable poster templates for church services, concerts, school events and sales. Customize online, download A4, A3 or A2 print-ready PDF, or order poster printing in Nairobi.",
    keywords: ["poster design Kenya", "church poster template", "event poster", "A3 poster printing Nairobi", "sale poster"],
    intro: [
      "Find a poster for every occasion: Sunday services and crusades, concerts and live music nights, back-to-school offers, grand openings and community events.",
      "Change the text, dates, venue and colours in minutes, add a QR code for directions or M-Pesa details, then download a print-ready file or let us print it in Nairobi.",
    ],
    faqs: [
      { q: "Which poster sizes can I print?", a: "Each template lists its size (A4, A3 or A2). The PDF comes out at that exact size, so any print shop can use it." },
      SHARED_FAQS.edit,
      SHARED_FAQS.print,
    ],
  },
  flyers: {
    title: "Flyer Templates: Business, Salon & Promo Flyers | Flyer Printing Kenya",
    h1: "Flyer templates",
    description:
      "Professional flyer templates for shops, salons, restaurants and services in Kenya. Edit your offer, prices and contacts online, then download or print flyers in Nairobi.",
    keywords: ["flyer design Kenya", "flyer printing Nairobi", "business flyer template", "salon flyer", "promo flyer"],
    intro: [
      "Promote an offer, an opening or a new service with a flyer that looks professional. Add your prices, phone number, WhatsApp and location in a few taps.",
      "Share the PNG on WhatsApp and Facebook, or print handouts from the PDF.",
    ],
    faqs: [SHARED_FAQS.edit, SHARED_FAQS.file, SHARED_FAQS.print],
  },
  "business-cards": {
    title: "Business Card Design & Printing in Nairobi | Editable Templates",
    h1: "Business card templates",
    description:
      "Design your business card online with editable 85 × 55 mm templates. Add your name, title, phone and a QR code, download a print-ready PDF, or order business card printing in Nairobi.",
    keywords: ["business card printing Nairobi", "business card design Kenya", "business card template", "QR code business card"],
    intro: [
      "Standard 85 × 55 mm business cards for every profession: consultants, salons, drivers, shops, creatives and corporate teams.",
      "Add a QR code that opens your WhatsApp, website or location, so customers reach you with one scan.",
    ],
    faqs: [
      { q: "What size are the business cards?", a: "The standard Kenyan size, 85 × 55 mm, with bleed included in the print-ready PDF." },
      SHARED_FAQS.print,
      SHARED_FAQS.edit,
    ],
  },
  invitations: {
    title: "Invitation Card Templates: Wedding, Ruracio & Graduation | Kenya",
    h1: "Invitation card templates",
    description:
      "Beautiful invitation card templates for weddings, ruracio, ngurario, birthdays, baby showers and graduations. Personalise names, dates and venue online, then share digitally or print in Nairobi.",
    keywords: ["wedding invitation cards Kenya", "ruracio invitation card", "graduation invitation", "birthday invitation template", "save the date"],
    intro: [
      "Invite guests in style: wedding and ruracio cards, birthday and graduation invitations, baby showers and save-the-dates.",
      "Send the image on WhatsApp in minutes, or order printed cards for guests who prefer them in hand.",
    ],
    faqs: [
      { q: "Can I send the invitation on WhatsApp?", a: "Yes. Download a PNG or JPG sized for phones and share it straight to WhatsApp, or print the PDF version." },
      SHARED_FAQS.edit,
      SHARED_FAQS.print,
    ],
  },
  certificates: {
    title: "Certificate Templates: Achievement, Appreciation & Completion",
    h1: "Certificate templates",
    description:
      "Printable certificate templates for schools, churches, training and corporate awards. Add names, dates and signatures online and download print-ready certificates in minutes.",
    keywords: ["certificate templates", "certificate of appreciation", "certificate of achievement", "school certificates Kenya", "printable certificate"],
    intro: [
      "Recognise students, staff, volunteers and course graduates with certificates of achievement, appreciation, participation and completion.",
      "Customize once and reuse the design for every name, then print on quality card or download PDFs.",
    ],
    faqs: [SHARED_FAQS.edit, SHARED_FAQS.file, SHARED_FAQS.print],
  },
  "social-media": {
    title: "Social Media Post Templates: Instagram, Facebook & WhatsApp Status",
    h1: "Social media templates",
    description:
      "Eye-catching social media templates for Instagram posts, Facebook ads and WhatsApp status. Edit text and photos online and download sharp images ready to post.",
    keywords: ["Instagram post templates", "WhatsApp status design", "Facebook post design", "social media graphics Kenya"],
    intro: [
      "Grow your business online with posts and status graphics sized for each platform.",
      "Swap in your photo, offer and contacts, then download a PNG or JPG ready to upload.",
    ],
    faqs: [SHARED_FAQS.edit, { q: "What sizes are the images?", a: "Each template uses the platform's recommended size, such as square posts or vertical status images." }],
  },
  menus: {
    title: "Menu Templates for Restaurants & Cafés | Menu Printing Nairobi",
    h1: "Menu templates",
    description:
      "Restaurant, café and event menu templates. Update dishes and prices online any time, download a print-ready PDF, or order menu printing in Nairobi.",
    keywords: ["restaurant menu design Kenya", "menu printing Nairobi", "café menu template", "event menu"],
    intro: [
      "Clear, appetising menus for restaurants, cafés, nyama choma joints and events.",
      "Prices changed? Edit and reprint in minutes; add a QR code linking to your online menu or WhatsApp orders.",
    ],
    faqs: [SHARED_FAQS.edit, SHARED_FAQS.print],
  },
  banners: {
    title: "Roll-up Banner Templates & Banner Printing in Nairobi",
    h1: "Banner templates",
    description:
      "Roll-up (pull-up) and landscape banner templates for events, churches, exhibitions and shops. Customize online and order banner printing in Nairobi with delivery across Kenya.",
    keywords: ["roll-up banner printing Nairobi", "roll up banner design Kenya", "pull-up banner", "event banner"],
    intro: [
      "Stand out at exhibitions, conferences, church events and shop fronts with roll-up and landscape banners.",
      "Large-format print files are generated at full size, so your banner prints sharp.",
    ],
    faqs: [SHARED_FAQS.edit, SHARED_FAQS.print],
  },
  "event-passes": {
    title: "Event Ticket, Badge & VIP Pass Templates | Print in Kenya",
    h1: "Event pass templates",
    description:
      "Event ticket, conference badge and VIP pass templates with QR codes. Personalise online and print for concerts, conferences, weddings and parties in Kenya.",
    keywords: ["event tickets printing Kenya", "VIP pass design", "conference badge template", "event ticket template"],
    intro: ["Tickets, name badges and VIP passes for concerts, conferences and private events, with QR codes for quick entry checks."],
    faqs: [SHARED_FAQS.edit, SHARED_FAQS.print],
  },
};

export function categorySeo(c: { slug: string; name: string; description: string | null }): CategorySeo {
  return (
    CATEGORY_SEO[c.slug] ?? {
      title: `${c.name} Templates | Customize & Print in Kenya`,
      h1: `${c.name} templates`,
      description: c.description ?? `Editable ${c.name.toLowerCase()} templates. Customize online, download print-ready files, or print in Nairobi.`,
      keywords: [`${c.name.toLowerCase()} templates`, `${c.name.toLowerCase()} printing Kenya`],
      intro: [],
      faqs: [SHARED_FAQS.edit, SHARED_FAQS.print],
    }
  );
}

/** Serialises JSON-LD so it can't break out of its <script> element. */
export const jsonLd = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });

/** "Business Cards" → "business card", "Event Passes" → "event pass" (for phrases like "editable … template"). */
export function singular(name: string): string {
  const n = name.toLowerCase();
  if (/(ss|x|ch|sh)es$/.test(n)) return n.slice(0, -2);
  if (/[^s]s$/.test(n)) return n.slice(0, -1);
  return n;
}
