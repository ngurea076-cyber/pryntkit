import { Button } from "@pryntkit/ui/components/button";
import Link from "next/link";
import { CustomizeButton } from "@/components/catalog/customize-button";
import { formatPrice, type TemplateDetail } from "@/lib/catalog";
import { optionalUserApi } from "@/lib/server-api";
import { BuyButton } from "./buy-button";
import { PurchaseBox } from "./purchase-box";

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });
const API_URL = process.env.API_URL ?? "http://localhost:4000";

async function paymentsEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/api/v1/payments/config`, { next: { revalidate: 60 } });
    return res.ok && ((await res.json()) as { enabled: boolean }).enabled;
  } catch {
    return false;
  }
}

/** Purchase / customize actions for the template page (server-rendered, entitlement-aware). */
export async function TemplatePurchasePanel({ template: t, signedIn }: { template: TemplateDetail; signedIn: boolean }) {
  const signInHref = `/sign-in?next=${encodeURIComponent(`/templates/${t.slug}`)}`;

  if (!t.customizable) {
    return <p className="rounded-md bg-surface px-4 py-3 text-center text-sm text-foreground/80">This template can&apos;t be customized online yet.</p>;
  }

  // Free: anyone can edit (guests in the browser); downloading asks for sign-in.
  if (t.access === "free") {
    return signedIn ? (
      <CustomizeButton templateId={t.id} slug={t.slug} />
    ) : (
      <div className="grid gap-2">
        <Button asChild size="lg" className="w-full">
          <Link href={`/templates/${t.slug}/edit` as never}>Customize this template</Link>
        </Button>
        <p className="text-center text-xs text-muted-foreground">No account needed to edit. Sign in to download.</p>
      </div>
    );
  }

  // Premium: access must be bought before editing.

  if (!signedIn) {
    return (
      <Button asChild size="lg" className="w-full">
        <Link href={signInHref as never}>Sign in to Buy</Link>
      </Button>
    );
  }

  const [access, enabled] = await Promise.all([
    optionalUserApi<{ active: boolean; expiresAt: string | null }>(`/me/entitlements/${t.id}`),
    paymentsEnabled(),
  ]);

  if (access?.active) {
    return (
      <div className="grid gap-3">
        <p className="rounded-md bg-success/10 px-4 py-3 text-center text-sm text-success">
          You have access until {dateFormat.format(new Date(access.expiresAt!))}
        </p>
        <CustomizeButton templateId={t.id} slug={t.slug} />
        {enabled && <BuyButton endpoint={`/checkout/templates/${t.id}`} label="Add 7 more days" variant="secondary" />}
      </div>
    );
  }

  if (!enabled) {
    return (
      <p className="rounded-md bg-surface px-4 py-3 text-center text-sm text-foreground/80">
        Online payments aren&apos;t switched on yet. <Link href="/contact?topic=payments" className="underline">Contact us</Link> to buy this template.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      {access?.expiresAt && (
        <p className="text-center text-sm text-muted-foreground">
          Your access ended {dateFormat.format(new Date(access.expiresAt))}. Your saved designs are still in your account.
        </p>
      )}
      <PurchaseBox
        kind="template"
        id={t.id}
        verb={`${access?.expiresAt ? "Renew" : "Buy"} 7-day access`}
        accessNote={`Regular price ${formatPrice(t)}`}
      />
    </div>
  );
}
