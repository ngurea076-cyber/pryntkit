import { Button } from "@pryntkit/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { CustomizeButton } from "@/components/catalog/customize-button";
import { apiFetch } from "@/lib/api";
import { formatPrice, type TemplateDetail } from "@/lib/catalog";
import { BuyButton } from "./buy-button";
import { PurchaseBox } from "./purchase-box";

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });

/** Purchase / customize actions for the template page (entitlement-aware). */
export function TemplatePurchasePanel({ template: t, signedIn }: { template: TemplateDetail; signedIn: boolean }) {
  const [searchParams] = useSearchParams();
  const duplicateDesignId = searchParams.get("duplicateDesign");
  const returnAfterPurchase = duplicateDesignId ? `/designs/${encodeURIComponent(duplicateDesignId)}/duplicate` : `/templates/${t.slug}/edit`;
  const signInNext = duplicateDesignId ? `/templates/${t.slug}?purchase=1&duplicateDesign=${encodeURIComponent(duplicateDesignId)}` : `/templates/${t.slug}?purchase=1`;
  const signInHref = `/sign-in?next=${encodeURIComponent(signInNext)}`;
  const isPremium = t.customizable && t.access === "premium" && signedIn;

  const access = useQuery({
    queryKey: ["entitlement", t.id],
    queryFn: () => apiFetch<{ active: boolean; expiresAt: string | null }>(`/me/entitlements/${t.id}`),
    enabled: isPremium,
  });
  const payments = useQuery({
    queryKey: ["payments-config"],
    queryFn: () => apiFetch<{ enabled: boolean }>("/payments/config"),
    enabled: isPremium,
  });

  if (!t.customizable) {
    return <p className="rounded-md bg-surface px-4 py-3 text-center text-sm text-foreground/80">This template can&apos;t be customized online yet.</p>;
  }

  // Free: anyone can edit; the template may allow downloads without sign-in.
  if (t.access === "free") {
    return (
      <div className="grid gap-2">
        <Button asChild size="lg" className="w-full">
          <Link to={`/templates/${t.slug}/edit`}>Customize this template</Link>
        </Button>
        <p className="text-center text-xs text-muted-foreground">Free templates can be edited without an account. {t.allowGuestDownload ? "Download without signing in." : "Sign in to download; your edits will be saved."}</p>
      </div>
    );
  }

  // Premium: access must be bought before editing.
  if (!signedIn) {
    return (
      <Button asChild size="lg" className="w-full">
        <Link to={signInHref}>Sign in to Buy</Link>
      </Button>
    );
  }

  if (access.isPending || payments.isPending) {
    return <div className="h-12 animate-pulse rounded-md bg-surface" />;
  }

  const enabled = payments.data?.enabled ?? false;
  const acc = access.data;

  if (duplicateDesignId) {
    if (!enabled) return <p className="rounded-md bg-surface px-4 py-3 text-center text-sm text-foreground/80">Online payments aren&apos;t switched on yet. <Link to="/contact?topic=payments" className="underline">Contact us</Link> to purchase a separate copy.</p>;
    return <PurchaseBox kind="template" id={t.id} verb={`Pay for a separate copy (${t.accessDays}-day access)`} accessNote={`Regular price ${formatPrice(t)}`} continueTo={returnAfterPurchase} />;
  }

  if (acc?.active) {
    return (
      <div className="grid gap-3">
        <p className="rounded-md bg-success/10 px-4 py-3 text-center text-sm text-success">
          You have access until {dateFormat.format(new Date(acc.expiresAt!))}
        </p>
        <CustomizeButton templateId={t.id} slug={t.slug} />
        {enabled && <BuyButton endpoint={`/checkout/templates/${t.id}`} label={`Add ${t.accessDays} more days`} variant="secondary" />}
      </div>
    );
  }

  if (!enabled) {
    return (
      <p className="rounded-md bg-surface px-4 py-3 text-center text-sm text-foreground/80">
        Online payments aren&apos;t switched on yet. <Link to="/contact?topic=payments" className="underline">Contact us</Link> to buy this template.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      {acc?.expiresAt && (
        <p className="text-center text-sm text-muted-foreground">
          Your access ended {dateFormat.format(new Date(acc.expiresAt))}. Your saved designs are still in your account.
        </p>
      )}
      <PurchaseBox
        kind="template"
        id={t.id}
        verb={`${acc?.expiresAt ? "Renew" : "Buy"} ${t.accessDays}-day access`}
        accessNote={`Regular price ${formatPrice(t)}`}
        continueTo={`/templates/${t.slug}/edit`}
      />
    </div>
  );
}
