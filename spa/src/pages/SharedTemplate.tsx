import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { Button } from "@pryntkit/ui/components/button";
import { PurchaseBox } from "@/components/checkout/purchase-box";
import { api, ApiError } from "@/lib/api";
import { formatPrice, getTemplate } from "@/lib/catalog";
import { useAuth } from "@/lib/auth";
import { designEditPath } from "@/lib/design-url";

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

type SharedTemplateState =
  | { kind: "loading" }
  | { kind: "redirect"; to: string }
  | { kind: "private"; data: SharedTemplateData }
  | { kind: "missing" }
  | { kind: "error" };

/** Opens an invited template in the editor when available, otherwise starts its purchase flow. */
export function SharedTemplate() {
  const { slug = "" } = useParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState<SharedTemplateState>({ kind: "loading" });

  useEffect(() => {
    if (loading || !slug) return;
    let active = true;
    setState({ kind: "loading" });

    async function startDesign(templateId: string) {
      const design = await api.post<{ id: string; slug: string }>("/designs", { templateId });
      if (active) navigate(designEditPath(design), { replace: true });
    }

    async function openInvitation() {
      try {
        const template = await getTemplate(slug);
        if (!active) return;

        if (template.access === "free") {
          setState({ kind: "redirect", to: `/templates/${encodeURIComponent(slug)}/edit` });
          return;
        }

        if (!user) {
          setState({ kind: "redirect", to: `/templates/${encodeURIComponent(slug)}?purchase=1` });
          return;
        }

        const entitlement = await api.get<{ active: boolean }>(`/me/entitlements/${template.id}`);
        if (!active) return;
        if (!entitlement.active) {
          setState({ kind: "redirect", to: `/templates/${encodeURIComponent(slug)}?purchase=1` });
          return;
        }
        await startDesign(template.id);
      } catch (error) {
        if (!active) return;
        if (!(error instanceof ApiError) || error.status !== 404) {
          setState({ kind: "error" });
          return;
        }

        if (!user) {
          setState({ kind: "missing" });
          return;
        }

        try {
          const data = await api.get<SharedTemplateData>(`/me/shared-templates/${encodeURIComponent(slug)}`);
          if (!active) return;
          if (data.permission === "USE" && data.canUse) {
            await startDesign(data.id);
            return;
          }
          setState({ kind: "private", data });
        } catch (shareError) {
          if (active) setState({ kind: "error" });
        }
      }
    }

    void openInvitation();
    return () => { active = false; };
  }, [slug, user, loading, navigate]);

  if (state.kind === "redirect") return <Navigate to={state.to} replace />;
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
    return <div className="mx-auto max-w-lg px-4 py-24 text-center"><h1 className="text-xl font-medium">This invitation is unavailable</h1><p className="mt-2 text-sm text-muted-foreground">It may have expired, been revoked, or been sent to a different account.</p><Link to="/dashboard/designs" className="mt-4 inline-block text-sm text-primary-text">Go to My designs</Link></div>;
  }

  if (!state.data.canUse && state.data.permission === "USE" && state.data.access.toUpperCase() === "PREMIUM") {
    return (
      <section className="mx-auto grid min-h-[55vh] max-w-xl content-center justify-items-center gap-5 px-4 py-16 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Premium invitation</p>
        <h1 className="text-3xl font-medium">{state.data.title}</h1>
        <p className="max-w-md text-sm text-muted-foreground">This premium template was shared with you. Purchase access to open it, save your own editable design, and download it.</p>
        <div className="w-full max-w-sm">
          <PurchaseBox
            kind="template"
            id={state.data.id}
            verb={`Buy ${state.data.accessDays}-day access`}
            accessNote={`Regular price ${formatPrice({ access: "premium", priceCents: state.data.priceCents })}`}
            continueTo={`/templates/${encodeURIComponent(state.data.slug)}/edit`}
          />
        </div>
        <Link to="/dashboard/shared" className="text-sm text-muted-foreground hover:text-foreground">Back to Shared with me</Link>
      </section>
    );
  }

  if (!state.data.canUse) {
    return <div className="mx-auto max-w-lg px-4 py-24 text-center"><h1 className="text-2xl font-medium">{state.data.title}</h1><p className="mt-3 text-sm text-muted-foreground">You can view this template, but the invitation doesn’t include permission to edit or download it.</p><Link to="/dashboard/shared" className="mt-5 inline-block text-sm text-primary-text">Back to Shared with me</Link></div>;
  }

  return <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">Opening the editor…</div>;
}
