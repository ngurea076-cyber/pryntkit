import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Providers } from "@/components/providers";
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, jsonLd, SITE_KEYWORDS, SITE_NAME, siteUrl } from "@/lib/seo";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans-family", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${DEFAULT_TITLE} | ${SITE_NAME}`, template: `%s | ${SITE_NAME}` },
  description: DEFAULT_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  applicationName: SITE_NAME,
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_KE", title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, images: [{ url: "/images/main-logo.png", alt: "PryntKit" }] },
  twitter: { card: "summary_large_image", title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, images: ["/images/main-logo.png"] },
  robots: { index: true, follow: true, googleBot: { "max-image-preview": "large", "max-snippet": -1 } },
  formatDetection: { telephone: false },
};

/** Site-wide structured data: the business, and the search box Google can show under the result. */
const siteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${siteUrl()}/#organization`,
      name: SITE_NAME,
      url: siteUrl(),
      description: DEFAULT_DESCRIPTION,
      areaServed: { "@type": "Country", name: "Kenya" },
      ...(process.env.BUSINESS_EMAIL ? { email: process.env.BUSINESS_EMAIL } : {}),
      ...(process.env.BUSINESS_PHONE ? { telephone: process.env.BUSINESS_PHONE } : {}),
      ...(process.env.BUSINESS_ADDRESS ? { address: process.env.BUSINESS_ADDRESS } : {}),
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl()}/#website`,
      name: SITE_NAME,
      url: siteUrl(),
      inLanguage: "en-KE",
      publisher: { "@id": `${siteUrl()}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${siteUrl()}/templates?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-KE" className={inter.variable}>
      <body className="flex min-h-dvh flex-col">
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(siteJsonLd)} />
        <Providers>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
