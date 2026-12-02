import type { Metadata } from "next";
import { ContactForm } from "@/components/info/contact-form";
import { InfoPage } from "@/components/info/info-page";
import { getSession } from "@/lib/session";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Contact", description: "Questions about templates, printing or an order? Send us a message." };

const TOPICS = ["general", "templates", "printing", "payments", "partnerships", "other"] as const;

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const [session, { topic }] = await Promise.all([getSession(), searchParams]);
  const initialTopic = TOPICS.find((t) => t === topic) ?? "general";

  return (
    <InfoPage eyebrow="Contact" title="Get in touch" intro="Questions about templates, printing or an order? We usually reply within one working day.">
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
        defaults={session ? { name: session.user.name, email: session.user.email } : undefined}
      />
    </InfoPage>
  );
}
