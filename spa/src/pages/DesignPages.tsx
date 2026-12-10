import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { OrganizerBuilder } from "@/components/builder/organizer-builder";
import { type BuilderData, TemplateBuilder } from "@/components/builder/template-builder";
import { Editor, type EditorDesign } from "@/components/editor/editor";
import { ClaimGuestDraft, GuestEditor, type GuestTemplate } from "@/components/editor/guest-editor";
import { api, apiFetch, ApiError } from "@/lib/api";
import { getTemplate } from "@/lib/catalog";
import { publicCache } from "@/lib/public-cache";
import { useAuth } from "@/lib/auth";
import { designEditPath } from "@/lib/design-url";

function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-[60svh] items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

function Problem({ message }: { message: string }) {
  return <p className="mx-auto max-w-md px-4 py-24 text-center text-muted-foreground">{message}</p>;
}

class EditorErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Design editor failed to render", error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="mx-auto grid min-h-[55vh] max-w-lg content-center justify-items-center gap-3 px-4 text-center">
          <h1 className="text-xl font-semibold">This design couldn’t be opened</h1>
          <p className="text-sm text-muted-foreground">The design data may be incomplete. Return to the template and try opening it again.</p>
          <Link to="/dashboard/designs" className="text-sm font-medium text-primary-text hover:underline">Back to My designs</Link>
        </div>
      );
    }
    return this.props.children;
  }
}

function isCompleteEditorDesign(design: EditorDesign): boolean {
  return !!design && typeof design.id === "string" && typeof design.title === "string"
    && !!design.template && typeof design.template.title === "string"
    && !!design.document && !!design.document.physical && Array.isArray(design.document.pages)
    && Array.isArray(design.fields) && !!design.values && typeof design.values === "object"
    && !!design.access && typeof design.access.canEdit === "boolean";
}

/** Loads JSON from the API, sending signed-out visitors to sign in (and back here afterwards). */
function useApiData<T>(path: string | null, publicTtlMs = 0) {
  const [state, setState] = useState<{ data?: T; error?: ApiError | Error }>({});
  useEffect(() => {
    if (!path) return;
    let live = true;
    setState({});
    const request = publicTtlMs > 0
      ? publicCache(`public-api:${path}`, () => api.get<T>(path), publicTtlMs)
      : api.get<T>(path);
    request.then((data) => live && setState({ data }), (error) => live && setState({ error }));
    return () => {
      live = false;
    };
  }, [path]);
  return state;
}

/** Staff template builder: /builder/:id */
export function BuilderPage() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const location = useLocation();
  const { data, error } = useApiData<BuilderData>(user?.isStaff && id ? `/admin/templates/${id}/builder` : null);

  if (loading) return <Loading />;
  if (!user) return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!user.isStaff) return <Problem message="Only staff can open the template builder." />;
  if (error) return <Problem message={error instanceof ApiError && error.status === 403 ? "You don't have permission to edit templates." : error.message} />;
  if (!data) return <Loading label="Opening the builder…" />;
  return <TemplateBuilder key={data.template.id} data={data} />;
}

/** A customer's saved design: /designs/edit/:slug (legacy UUID links still resolve). */
export function DesignEditorPage() {
  const { id, slug } = useParams();
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const apiPath = user ? (slug ? `/designs/slug/${encodeURIComponent(slug)}` : id ? `/designs/${encodeURIComponent(id)}` : null) : null;
  const { data, error } = useApiData<EditorDesign>(apiPath);
  const [resolvingTemplate, setResolvingTemplate] = useState<boolean | null>(null);

  useEffect(() => {
    if (!id || slug || loading) return;
    const isGuestLookup = !user;
    const isMissingDesign = !!user && error instanceof ApiError && error.status === 404;
    if (!isGuestLookup && !isMissingDesign) return;
    let live = true;
    setResolvingTemplate(true);
    api.get<{ slug: string }>(`/templates/id/${encodeURIComponent(id)}/edit-target`)
      .then(({ slug }) => {
        if (live) window.location.replace(`/templates/${encodeURIComponent(slug)}/edit`);
      })
      .catch(() => {
        if (live) setResolvingTemplate(false);
      });
    return () => { live = false; };
  }, [loading, user, id, slug, error]);

  useEffect(() => {
    if (!data) return;
    const canonical = designEditPath(data);
    if (location.pathname !== canonical) navigate(canonical, { replace: true });
  }, [data, location.pathname, navigate]);

  if (loading) return <Loading />;
  if (!user) return slug ? <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace /> : resolvingTemplate !== false ? <Loading label="Opening template…" /> : <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (error && resolvingTemplate) return <Loading label="Opening template…" />;
  if (error) return <Problem message={error instanceof ApiError && error.status === 404 ? "This design doesn't exist or isn't yours." : error.message} />;
  if (!data) return <Loading label="Loading editor…" />;
  if (!isCompleteEditorDesign(data)) return <Problem message="This design is missing required template data. Return to the template and create a new design." />;
  // Remount when the server revision changes (after reloading a newer version).
  return <EditorErrorBoundary key={`${data.id}:${data.revision}`}><Editor design={data} /></EditorErrorBoundary>;
}

/** One-time return from checkout: the server consumes the newly paid order item for premium copies. */
export function DuplicateDesignPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (!id || started.current) return;
    started.current = true;
    api.post<{ id: string; slug: string }>(`/designs/${encodeURIComponent(id)}/duplicate`)
      .then((copy) => navigate(designEditPath(copy), { replace: true }))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "The design could not be duplicated."));
  }, [id, navigate]);
  if (error) return <div className="mx-auto grid min-h-[50vh] max-w-lg content-center justify-items-center gap-4 px-4 text-center"><p role="alert" className="text-sm text-destructive">{error}</p><Link to="/dashboard/designs" className="text-sm font-medium text-primary-text">Return to My designs</Link></div>;
  return <Loading label="Creating your separate copy…" />;
}

/**
 * Free templates can be edited without an account (downloading needs sign-in); premium
 * templates go back to their page, where access is bought first. /templates/:slug/edit
 */
export function GuestEditPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { data, error } = useApiData<GuestTemplate>(slug ? `/templates/${encodeURIComponent(slug)}/editor` : null, 60_000);
  const premiumStart = useRef<string | null>(null);
  const [startingPremium, setStartingPremium] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!(error instanceof ApiError) || error.status !== 403 || !slug) return;
    if (!user) {
      navigate(`/templates/${slug}`, { replace: true });
      return;
    }
    const key = `${user.id}:${slug}`;
    if (premiumStart.current === key) return;
    premiumStart.current = key;
    setStartingPremium(true);
    getTemplate(slug)
      .then((template) => apiFetch<{ id: string; slug: string }>("/designs", {
        method: "POST",
        body: JSON.stringify({ templateId: template.id }),
      }))
      .then((design) => navigate(designEditPath(design), { replace: true }))
      .catch(() => navigate(`/templates/${slug}`, { replace: true }));
  }, [error, loading, navigate, slug, user]);

  if (loading || startingPremium || (!data && !error)) return <Loading label={startingPremium ? "Opening your purchased template…" : "Loading editor…"} />;
  if (error instanceof ApiError && error.status === 403) return <Loading label={user ? "Opening your purchased template…" : "Opening template page…"} />;
  if (error) return <Problem message={error instanceof ApiError && error.status === 404 ? "This template isn't available." : error.message} />;
  if (user) return <ClaimGuestDraft templateId={data!.template.id} slug={data!.template.slug} fields={data!.fields} />;
  return <GuestEditor data={data!} />;
}

/** Event organizers design their own private poster templates: /design-studio/:id */
export function DesignStudioPage() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const location = useLocation();
  const { data, error } = useApiData<BuilderData>(user && id ? `/organizer/my-templates/${id}/builder` : null);

  if (loading) return <Loading />;
  if (!user) return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (error) {
    const status = error instanceof ApiError ? error.status : 0;
    return <Problem message={status === 403 ? "The design studio is for creator accounts. Switch to a creator account in Account settings." : status === 404 ? "This template doesn't exist or isn't yours." : error.message} />;
  }
  if (!data) return <Loading label="Opening the design studio…" />;
  return <OrganizerBuilder key={data.template.id} data={data} />;
}
