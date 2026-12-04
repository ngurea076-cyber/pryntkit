import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Button } from "@pryntkit/ui/components/button";
import { CustomizeButton } from "@/components/catalog/customize-button";
import { PurchaseBox } from "@/components/checkout/purchase-box";
import { api, ApiError } from "@/lib/api";
import { formatPrice, getTemplate } from "@/lib/catalog";
import { useAuth } from "@/lib/auth";

interface SharedTemplateData {
  id: string;
  slug: string;
  title: string;
  description: string;
  access: "FREE" | "PREMIUM";
  priceCents: number;
  accessDays: number;
  permission: "VIEW" | "USE";
  canUse: boolean;
}

/** Opens invitation links, routing public templates through the regular free/premium page. */
export function SharedTemplate() {
  const { slug = "" } = useParams();
  const { user, loading } = useAuth();
  const [state, setState] = useState<{ kind: "loading" } | { kind: "public" } | { kind: "private"; data: SharedTemplateData } | { kind: "missing" } | { kind: "error" }>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });

    // Public links should remain usable by guests; the normal template page decides whether
    // the visitor gets the free editor or the premium purchase flow.
    getTemplate(slug).then(
      () => active && setState({ kind: "public" }),
      async (error) => {
        if (error instanceof ApiError && error.status !== 404) {
          if (active) setState({ kind: "error" });
          return;
        }
        if (!user) {
          if (active) setState({ kind: "missing" });
          return;
        }
        try {
          const data = await api.get<SharedTemplateData>(`/me/shared-templates/${encodeURIComponent(slug)}`);
          if (active) setState({ kind: "private", data });
        } catch (shareError) {
          if (active) setState({ kind: shareError instanceof ApiError && shareError.status === 404 ? "missing" : "error" });
        }
      },
    );

    return () => { active = false; };
  }, [slug, user]);

  if (state.kind === "public") return <Navigate to={`/templates/${encodeURIComponent(slug)}`} replace />;
  if (state.kind === "loading" || loading) return <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">Opening your invitation…</div>;

  if (state.kind === "missing" && !user) {
    return (
      <div className="mx-auto grid min-h-[55vh] max-w-lg content-center justify-items-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-medium">Sign in to open this invitation</h1>
        <p className="text-sm text-muted-foreground">Use the account for the email address the template was shared with.</p>
        <Button asChild><Link to={`/sign-in?next=${encodeURIComponent(`/shared/${slug}`)}`}>Sign in</Link></Button>
      </div>
    );
  }

  if (state.kind === "missing" || state.kind === "error") {
    return <div className="mx-auto max-w-lg px-4 py-24 text-center"><h1 className="text-xl font-medium">This invitation is unavailable</h1><p className="mt-2 text-sm text-muted-foreground">It may have expired, been revoked, or been sent to a different account.</p><Link to="/dashboard/designs" className="mt-4 inline-block text-sm text-primary">Go to My designs</Link></div>;
  }

  if (!state.data.canUse && state.data.permission === "USE" && state.data.access === "PREMIUM") {
    return (
      <section className="mx-auto grid min-h-[55vh] max-w-xl content-center justify-items-center gap-5 px-4 py-16 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Premium invitation</p>
        <h1 className="text-3xl font-medium">{state.data.title}</h1>
        <p className="max-w-md text-sm text-muted-foreground">This premium template was shared with you. Purchase access to open it, save your own editable design, and download it.</p>
        <div className="w-full max-w-sm">
          <PurchaseBox kind="template" id={state.data.id} verb={`Buy ${state.data.accessDays}-day access`} accessNote={`Regular price ${formatPrice({ access: "premium", priceCents: state.data.priceCents })}`} />
        </div>
        <Link to="/dashboard/shared" className="text-sm text-muted-foreground hover:text-foreground">Back to Shared with me</Link>
      </section>
    );
  }

  if (!state.data.canUse) {
    return <div className="mx-auto max-w-lg px-4 py-24 text-center"><h1 className="text-2xl font-medium">{state.data.title}</h1><p className="mt-3 text-sm text-muted-foreground">You can view this template, but the invitation doesn’t include permission to edit or download it.</p><Link to="/dashboard/shared" className="mt-5 inline-block text-sm text-primary">Back to Shared with me</Link></div>;
  }

  return (
    <section className="mx-auto grid min-h-[55vh] max-w-xl content-center justify-items-center gap-5 px-4 py-16 text-center">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Private template invitation</p>
      <h1 className="text-3xl font-medium">{state.data.title}</h1>
      <p className="max-w-md text-sm text-muted-foreground">This template was shared with you. Start a personal copy to edit it and download your design.</p>
      <div className="w-full max-w-sm"><CustomizeButton templateId={state.data.id} slug={state.data.slug} /></div>
      <Link to="/dashboard/shared" className="text-sm text-muted-foreground hover:text-foreground">Back to Shared with me</Link>
    </section>
  );
}
