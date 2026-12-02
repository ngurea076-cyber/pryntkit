import { Button } from "@pryntkit/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { TemplateGrid } from "@/components/catalog/template-card";
import { PurchaseBox } from "@/components/checkout/purchase-box";
import { getBundle, kes } from "@/lib/bundles";
import { getSession } from "@/lib/session";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const b = await getBundle((await params).slug);
  return { title: b.title, description: b.description };
}

const API_URL = process.env.API_URL ?? "http://localhost:4000";

export default async function BundlePage({ params }: Props) {
  const { slug } = await params;
  const [b, session, config] = await Promise.all([
    getBundle(slug),
    getSession(),
    fetch(`${API_URL}/api/v1/payments/config`, { next: { revalidate: 60 } })
      .then((r) => r.json() as Promise<{ enabled: boolean }>)
      .catch(() => ({ enabled: false })),
  ]);

  return (
    <div className="mx-auto grid max-w-[1440px] gap-14 px-4 py-12 sm:px-8">
      <div className="mx-auto grid max-w-xl gap-4 text-center">
        <p className="text-xs font-medium tracking-[0.25em] text-muted-foreground uppercase">Bundle</p>
        <h1 className="text-4xl font-medium sm:text-[40px]">{b.title}</h1>
        <p className="text-[15px] text-foreground/80">{b.description}</p>
        <div className="flex items-baseline justify-center gap-3">
          <span className="text-3xl tabular-nums">{kes(b.priceCents)}</span>
          {b.savingsCents > 0 && (
            <span className="text-sm text-muted-foreground">
              <span className="line-through">{kes(b.originalPriceCents)}</span> · save {kes(b.savingsCents)}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Includes {b.accessDays} days of editing and downloads for all {b.templates.length} templates, starting when your payment is
          confirmed. If you already have access to one of them, the extra days are added after it ends.
        </p>
        <div className="mx-auto w-full max-w-sm">
          {!session ? (
            <Button asChild size="lg" className="w-full">
              <Link href={`/sign-in?next=${encodeURIComponent(`/bundles/${b.slug}`)}`}>Sign in to Buy</Link>
            </Button>
          ) : config.enabled ? (
            <PurchaseBox kind="bundle" id={b.id} verb="Buy bundle" accessNote={`${b.accessDays}-day access to ${b.templates.length} templates`} />
          ) : (
            <p className="rounded-md bg-surface px-4 py-3 text-sm text-foreground/80">
              Online payments aren&apos;t switched on yet. <Link href="/contact?topic=payments" className="underline">Contact us</Link> to buy this bundle.
            </p>
          )}
        </div>
      </div>
      <section className="grid gap-6">
        <h2 className="text-center text-2xl font-medium">What&apos;s included</h2>
        <TemplateGrid templates={b.templates} />
      </section>
    </div>
  );
}
