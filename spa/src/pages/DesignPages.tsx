import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { OrganizerBuilder } from "@/components/builder/organizer-builder";
import { type BuilderData, TemplateBuilder } from "@/components/builder/template-builder";
import { Editor, type EditorDesign } from "@/components/editor/editor";
import { ClaimGuestDraft, GuestEditor, type GuestTemplate } from "@/components/editor/guest-editor";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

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

/** Loads JSON from the API, sending signed-out visitors to sign in (and back here afterwards). */
function useApiData<T>(path: string | null) {
  const [state, setState] = useState<{ data?: T; error?: ApiError | Error }>({});
  useEffect(() => {
    if (!path) return;
    let live = true;
    setState({});
    api.get<T>(path).then((data) => live && setState({ data }), (error) => live && setState({ error }));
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

/** A customer's saved design: /designs/:id */
export function DesignEditorPage() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const location = useLocation();
  const { data, error } = useApiData<EditorDesign>(user && id ? `/designs/${id}` : null);
  const [resolvingTemplate, setResolvingTemplate] = useState<boolean | null>(null);

  useEffect(() => {
    if (!id || loading) return;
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
  }, [loading, user, id, error]);

  if (loading) return <Loading />;
  if (!user) return resolvingTemplate !== false ? <Loading label="Opening template…" /> : <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (error && resolvingTemplate) return <Loading label="Opening template…" />;
  if (error) return <Problem message={error instanceof ApiError && error.status === 404 ? "This design doesn't exist or isn't yours." : error.message} />;
  if (!data) return <Loading label="Loading editor…" />;
  // Remount when the server revision changes (after reloading a newer version).
  return <Editor key={`${data.id}:${data.revision}`} design={data} />;
}

/**
 * Free templates can be edited without an account (downloading needs sign-in); premium
 * templates go back to their page, where access is bought first. /templates/:slug/edit
 */
export function GuestEditPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { data, error } = useApiData<GuestTemplate>(slug ? `/templates/${encodeURIComponent(slug)}/editor` : null);

  useEffect(() => {
    if (error instanceof ApiError && error.status === 403) navigate(`/templates/${slug}`, { replace: true });
  }, [error, navigate, slug]);

  if (loading || (!data && !error)) return <Loading label="Loading editor…" />;
  if (error) return <Problem message={error instanceof ApiError && error.status === 404 ? "This template isn't available." : error.message} />;
  if (user) return <ClaimGuestDraft templateId={data!.template.id} slug={data!.template.slug} />;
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
