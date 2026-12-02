import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Button } from "@pryntkit/ui/components/button";
import { BundleCard } from "@/components/catalog/bundle-card";
import { TemplateGrid } from "@/components/catalog/template-card";
import { PurchaseBox } from "@/components/checkout/purchase-box";
import { getBundle, getBundles, kes } from "@/lib/bundles";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function Bundles() {
  const bundles = useQuery({ queryKey: ["bundles"], queryFn: getBundles });

  return (
    <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-12 sm:px-8">
      <div className="grid gap-2 text-center">
        <h1 className="text-4xl font-medium sm:text-[40px]">Bundles</h1>
        <p className="text-sm text-muted-foreground">Everything for one occasion, for less than buying separately.</p>
      </div>
      {bundles.isPending ? (
        <p className="rounded-2xl bg-surface py-16 text-center text-sm text-muted-foreground">Loading…</p>
      ) : !bundles.data || bundles.data.length === 0 ? (
        <p className="rounded-2xl bg-surface py-16 text-center text-sm text-muted-foreground">No bundles are available right now.</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {bundles.data.map((b) => (
            <li key={b.id}>
              <BundleCard bundle={b} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function BundleDetail() {
  const { slug } = useParams();
  const { user, loading } = useAuth();
  const bundle = useQuery({ queryKey: ["bundle", slug], queryFn: () => getBundle(slug!), enabled: !!slug });
  const config = useQuery({
    queryKey: ["payments-config"],
    queryFn: () => apiFetch<{ enabled: boolean }>("/payments/config"),
  });

  if (bundle.isPending || loading)
    return <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">Loading…</div>;
  if (bundle.isError || !bundle.data)
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center text-muted-foreground">
        Bundle not found. <Link to="/bundles" className="text-primary">Browse bundles</Link>
      </div>
    );

  const b = bundle.data;
  const session = !!user;
  const enabled = config.data?.enabled ?? false;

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
              <Link to={`/sign-in?next=${encodeURIComponent(`/bundles/${b.slug}`)}`}>Sign in to Buy</Link>
            </Button>
          ) : enabled ? (
            <PurchaseBox kind="bundle" id={b.id} verb="Buy bundle" accessNote={`${b.accessDays}-day access to ${b.templates.length} templates`} />
          ) : (
            <p className="rounded-md bg-surface px-4 py-3 text-sm text-foreground/80">
              Online payments aren&apos;t switched on yet. <Link to="/contact?topic=payments" className="underline">Contact us</Link> to buy this bundle.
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
