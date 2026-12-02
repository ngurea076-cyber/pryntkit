import { Button } from "@pryntkit/ui/components/button";
import { Eye, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomizeButton } from "@/components/catalog/customize-button";
import { PurchaseBox } from "@/components/checkout/purchase-box";
import { formatPrice, type TemplateCard } from "@/lib/catalog";
import { optionalUserApi, userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Shared design", robots: { index: false } };

interface SharedDetail extends TemplateCard {
  description: string;
  customizable: boolean;
  permission: "VIEW" | "USE";
  shareExpiresAt: string | null;
  purchase: { active: boolean; expiresAt: string | null } | null;
}

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

/** A private template opened through an email invitation. */
export default async function SharedTemplatePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) notFound();
  const t = await optionalUserApi<SharedDetail>(`/me/shared-templates/${slug}`);
  if (!t) {
    // Signed in but not invited (or the invitation ended): same message either way.
    await userApi(`/me`, { returnTo: `/shared/${slug}` });
    return (
      <div className="mx-auto grid max-w-lg justify-items-center gap-4 px-4 py-24 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-secondary text-primary">
          <Lock className="size-6" />
        </span>
        <h1 className="text-2xl font-medium">This design isn&apos;t available</h1>
        <p className="text-sm text-muted-foreground">
          It may be private and shared with a different email address, or the invitation may have ended. Make sure you&apos;re signed in with the
          address the invitation was sent to.
        </p>
        <Button asChild variant="secondary">
          <Link href="/dashboard/shared">Shared with me</Link>
        </Button>
      </div>
    );
  }

  const needsPurchase = t.access === "premium" && !t.purchase?.active;
  return (
    <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-10 sm:px-8 lg:grid-cols-[1.3fr_1fr] lg:gap-14 lg:py-16">
      <div className="rounded-[2rem] border bg-surface/70 p-2">
        <div className="bg-brand-gradient-soft flex aspect-[4/5] items-center justify-center rounded-[1.6rem] border p-8 sm:p-12">
          {/* eslint-disable-next-line @next/next/no-img-element -- invitee-only preview */}
          <img src={`/api/v1/me/shared-templates/${t.slug}/preview.svg`} alt={`${t.title} preview`} className="max-h-full max-w-full object-contain shadow-float" />
        </div>
      </div>

      <aside className="grid content-start gap-6">
        <div className="grid gap-3">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-primary">
            <Lock className="size-3.5" /> Private · shared with you
          </span>
          <h1 className="text-[32px] leading-tight font-medium tracking-tight">{t.title}</h1>
          <p className="text-2xl tabular-nums">{formatPrice(t)}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">{t.description}</p>
        </div>

        <dl className="grid divide-y border-y text-sm">
          <Row label="Size" value={t.sizeLabel} />
          <Row label="Your access" value={t.permission === "USE" ? "View & customize" : "View only"} />
          {t.shareExpiresAt && <Row label="Invitation ends" value={dateFormat.format(new Date(t.shareExpiresAt))} />}
        </dl>

        {t.permission === "VIEW" ? (
          <p className="flex items-start gap-2 rounded-2xl bg-surface p-4 text-sm text-muted-foreground">
            <Eye className="mt-0.5 size-4 shrink-0 text-primary" /> You can view this design. Ask the sender for &ldquo;view &amp; use&rdquo; access to customize
            and download it.
          </p>
        ) : !t.customizable ? (
          <p className="rounded-2xl bg-surface p-4 text-sm text-muted-foreground">This design can&apos;t be customized online yet.</p>
        ) : needsPurchase ? (
          <PurchaseBox kind="template" id={t.id} verb={`${t.purchase?.expiresAt ? "Renew" : "Buy"} 7-day access`} accessNote={`Regular price ${formatPrice(t)}`} />
        ) : (
          <CustomizeButton templateId={t.id} slug={t.slug} />
        )}
      </aside>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
