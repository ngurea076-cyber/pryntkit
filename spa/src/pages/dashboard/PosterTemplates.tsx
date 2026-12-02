import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { applyFields, defaultValues, type DesignDocument, type TemplateField } from "@pryntkit/design-schema";
import { renderSvg } from "@pryntkit/renderer";
import { Button } from "@pryntkit/ui/components/button";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { api, ApiError } from "@/lib/api";
import { imageUrl } from "@/lib/export";

interface Row {
  id: string;
  title: string;
  sizeLabel: string;
  status: "DRAFT" | "PUBLISHED";
  updatedAt: string;
  publishedVersion: number | null;
  campaigns: number;
  document: DesignDocument | null;
  fields: TemplateField[];
}
interface Size { key: string; label: string; width: number; height: number; unit: string }

/** Sizes that make sense for event posters, shown first. */
const POSTER_FIRST = ["INSTAGRAM_POST", "INSTAGRAM_STORY", "FACEBOOK_POST", "A4", "A3", "A2", "ROLLUP"];
const dt = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Something went wrong");

/** An organizer's own event poster templates, built in the design studio. */
export function PosterTemplates() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [sizes, setSizes] = useState<Size[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get<{ data: Row[] }>("/organizer/my-templates").then((r) => setRows(r.data), (e) => setError(errorText(e)));
  }, []);
  useEffect(() => {
    load();
    api.get<{ data: Size[] }>("/organizer/builder/sizes").then((r) => setSizes(r.data)).catch(() => {});
  }, [load]);

  return (
    <>
      <PageHeading
        title="My poster templates"
        description="Design your own event poster from scratch — your branding, your layout. Only you can use these templates, in your own campaigns; they never appear in the marketplace."
      />
      <div className="grid gap-8">
        <NewPosterTemplateForm sizes={sizes} />
        {error && <p className="text-sm text-destructive">{error}</p>}
        {rows === null ? null : rows.length === 0 ? (
          <EmptyState
            title="No templates yet"
            body="Create one above, add your event's artwork, text and a photo frame, then mark which fields attendees fill in (their name, photo…). Publish it to use it in a campaign."
          />
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((t) => <TemplateCard key={t.id} t={t} onChanged={load} />)}
          </ul>
        )}
      </div>
    </>
  );
}

function TemplateCard({ t, onChanged }: { t: Row; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => {
    if (!t.document || t.document.schemaVersion !== 1) return null;
    try {
      return renderSvg(applyFields(t.document, t.fields, defaultValues(t.fields)), { page: 0, imageResolver: imageUrl });
    } catch {
      return null;
    }
  }, [t.document, t.fields]);

  async function archive() {
    if (!confirm(`Archive “${t.title}”? It disappears from this list and from new campaigns. Posters already made are kept.`)) return;
    setBusy(true);
    try {
      await api.post(`/organizer/my-templates/${t.id}/archive`);
      onChanged();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <li className="grid content-start gap-3">
      <Link to={`/design-studio/${t.id}`} className="flex aspect-square items-center justify-center rounded-md bg-surface p-4 transition-colors hover:bg-secondary" aria-label={`Edit ${t.title}`}>
        {preview ? (
          // Our own renderer's output (validated document, escaped text).
          <div className="flex size-full items-center justify-center [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full [&>svg]:shadow-md" dangerouslySetInnerHTML={{ __html: preview }} />
        ) : (
          <span className="text-sm text-muted-foreground">No preview</span>
        )}
      </Link>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{t.title}</p>
          <p className="text-xs text-muted-foreground">
            {t.sizeLabel} · edited {dt.format(new Date(t.updatedAt))}
            {t.campaigns > 0 && ` · ${t.campaigns} campaign${t.campaigns === 1 ? "" : "s"}`}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${t.publishedVersion ? "bg-success-soft text-success" : "bg-secondary text-secondary-foreground"}`}>
          {t.publishedVersion ? `Published v${t.publishedVersion}` : "Draft"}
        </span>
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <Link to={`/design-studio/${t.id}`} className="font-medium underline underline-offset-4">Edit design</Link>
        {t.publishedVersion && <Link to="/dashboard/events" className="underline underline-offset-4">Use in a campaign</Link>}
        <button type="button" disabled={busy} onClick={() => void archive()} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">Archive</button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </li>
  );
}

function NewPosterTemplateForm({ sizes }: { sizes: Size[] }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [size, setSize] = useState("INSTAGRAM_POST");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ordered = [...sizes].sort((x, y) => (POSTER_FIRST.indexOf(x.key) + 1 || 99) - (POSTER_FIRST.indexOf(y.key) + 1 || 99));
  const control = "h-11 w-full rounded-xl border border-border bg-white px-3 text-sm outline-none focus:border-primary";

  return (
    <form
      className="grid gap-4 rounded-md bg-surface p-5 sm:grid-cols-[1fr_260px_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const r = await api.post<{ id: string }>("/organizer/my-templates", { title, size, pages: 1 });
          navigate(`/design-studio/${r.id}`);
        } catch (err) {
          setError(errorText(err));
          setBusy(false);
        }
      }}
    >
      <label className="grid gap-1.5 text-sm font-medium">
        Template name
        <input className={control} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Summit 2027 — I Will Be Attending" required minLength={3} maxLength={120} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Size
        <select className={control} value={size} onChange={(e) => setSize(e.target.value)}>
          {ordered.map((s) => (
            <option key={s.key} value={s.key}>{`${s.label}${s.key.endsWith("LANDSCAPE") ? " landscape" : ""} · ${s.width} × ${s.height} ${s.unit}`}</option>
          ))}
        </select>
      </label>
      <Button type="submit" loading={busy}>Create &amp; open builder</Button>
      {error && <p className="text-sm text-destructive sm:col-span-3">{error}</p>}
    </form>
  );
}
