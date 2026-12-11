import { useEffect, useMemo, useState } from "react";
import { Archive, Copy, Eye, Lock, Plus, Rocket, RotateCcw, Star, Wand2 } from "lucide-react";
import { api, formatKsh } from "../../lib/api";
import type { Paginated } from "../../lib/types";
import { Button, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, Field, Modal, useResource } from "./shared";
import { useNavigate } from "react-router-dom";
import { applyFields, defaultValues, type DesignDocument, type TemplateField } from "@pryntkit/design-schema";
import { renderSvg } from "@pryntkit/renderer";
import { imageUrl } from "../../lib/export";
import { EditTemplateDialog, type EditableTemplate } from "./EditTemplateDialog";

interface AdminTpl extends EditableTemplate { id: string; slug: string; title: string; status: string; access: string; priceCents: number; isFeatured: boolean; isPrivate: boolean; hasDraft: boolean; deletedAt?: string | null; hasUnpublishedChanges?: boolean; thumbnailKey: string | null; previewUrl: string | null; viewCount: number; category: { slug: string; name: string } | null; design?: { document: DesignDocument | null; fields: TemplateField[] } }
interface Cat { id: string; name: string }

export function AdminTemplates() {
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const { data, loading, reload, error: loadError } = useResource<Paginated<AdminTpl>>(`/admin/templates?perPage=50${status ? `&status=${status}` : ""}&q=${encodeURIComponent(q)}`, { data: [], meta: { page: 1, lastPage: 1, total: 0 } });
  const [cats, setCats] = useState<Cat[]>([]);
  const [creating, setCreating] = useState(false);
  const [meta, setMeta] = useState<AdminTpl | null>(null);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { api.get<Cat[] | { data: Cat[] }>("/admin/categories").then((r) => setCats(Array.isArray(r) ? r : r.data ?? [])); }, []);

  async function act(id: string, action: "publish" | "archive") {
    try { await api.post(`/admin/templates/${id}/${action}`); reload(); } catch (e) { alert(errorText(e)); }
  }
  async function remove(t: AdminTpl) {
    if (!window.confirm(`Remove “${t.title}” from the catalogue? Existing customer designs and purchase history will be preserved.`)) return;
    try { await api.del(`/admin/templates/${t.id}`); reload(); } catch (e) { alert(errorText(e)); }
  }
  async function feature(t: AdminTpl) { await api.patch(`/admin/templates/${t.id}`, { is_featured: !t.isFeatured }); reload(); }
  async function duplicate(t: AdminTpl) {
    try {
      const copy = await api.post<{ id: string }>(`/admin/templates/${t.id}/duplicate`, {});
      navigate(`/builder/${copy.id}`);
    } catch (e) { alert(errorText(e)); }
  }
  async function restore(t: AdminTpl) {
    try { await api.post(`/admin/templates/${t.id}/restore`); reload(); } catch (e) { alert(errorText(e)); }
  }
  async function restoreAll() {
    if (!window.confirm("Restore all removed templates to their previous catalogue status?")) return;
    try { await api.post("/admin/templates/restore-deleted"); setStatus(""); } catch (e) { alert(errorText(e)); }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Templates" action={<div className="flex gap-2">{status === "DELETED" && <Button variant="outline" onClick={restoreAll}><RotateCcw className="size-4" /> Restore all</Button>}<Button onClick={() => setCreating(true)}><Plus className="size-4" /> New template</Button></div>} />
      <div className="mb-4 flex gap-2">
        <form onSubmit={(e) => { e.preventDefault(); reload(); }} className="flex-1"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" /></form>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-border px-3 py-2 text-sm">
          <option value="">All statuses</option><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option><option value="DELETED">Deleted</option>
        </select>
      </div>

      {loadError && <p role="alert" className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Could not load templates: {loadError}. If this appeared after deployment, run <code>php artisan migrate --force</code> in the Laravel directory.</p>}

      {data.data.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">No templates match. Try another search or status.</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {data.data.map((t) => (
            <li key={t.id}>
              <TemplateTile tpl={t} onFeature={() => feature(t)} onBuilder={() => navigate(`/builder/${t.id}`)} onDuplicate={() => duplicate(t)} onRestore={() => restore(t)} onEdit={() => setMeta(t)} onPublish={() => act(t.id, "publish")} onArchive={() => act(t.id, "archive")} onDelete={() => remove(t)} />
            </li>
          ))}
        </ul>
      )}

      {creating && <CreateModal cats={cats} onClose={() => setCreating(false)} onDone={(id) => navigate(`/builder/${id}`)} />}
      {meta && <EditTemplateDialog tpl={meta} cats={cats} onClose={() => setMeta(null)} onDone={() => { setMeta(null); reload(); }} />}
    </div>
  );
}

interface SizePreset { key: string; width: number; height: number; unit: "mm" | "px"; label: string }

/** New template: title, URL, size preset, category and pages; then straight into the builder. */
function CreateModal({ cats, onClose, onDone }: { cats: Cat[]; onClose: () => void; onDone: (id: string) => void }) {
  const [sizes, setSizes] = useState<SizePreset[]>([]);
  const [form, setForm] = useState({ title: "", slug: "", seoTitle: "", seoDescription: "", seoKeywords: "", category_id: cats[0]?.id ?? "", size: "A4", customWidth: "210", customHeight: "297", customUnit: "mm" as "mm" | "px", customLabel: "", pages: 1, variantMode: "SIZES" as "SIZES" | "PAGES" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get<{ data: SizePreset[] }>("/admin/builder/sizes").then((r) => setSizes(r.data)).catch(() => {}); }, []);
  const autoSlug = form.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const payload = form.size === "CUSTOM"
        ? { ...form, variant_mode: form.variantMode, pages: form.variantMode === "SIZES" ? 1 : form.pages, seo_title: form.seoTitle || undefined, seo_description: form.seoDescription || undefined, seo_keywords: form.seoKeywords || undefined, custom_width: Number(form.customWidth), custom_height: Number(form.customHeight), custom_unit: form.customUnit, custom_label: form.customLabel || undefined, slug: form.slug || undefined }
        : { title: form.title, slug: form.slug || undefined, seo_title: form.seoTitle || undefined, seo_description: form.seoDescription || undefined, seo_keywords: form.seoKeywords || undefined, category_id: form.category_id, size: form.size, variant_mode: form.variantMode, pages: form.variantMode === "SIZES" ? 1 : form.pages };
      const res = await api.post<{ id: string }>("/admin/templates", payload);
      onDone(res.id);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }
  const select = "rounded-xl border border-border px-3 py-2 text-sm";
  return (
    <Modal title="New template" onClose={onClose}>
      <div className="grid gap-3">
        <Field label="Title"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Gala Night Poster" /></Field>
        <details className="rounded-xl border border-border px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">Search engine details</summary>
          <div className="mt-3 grid gap-3">
            <Field label="SEO title (optional)"><Input maxLength={70} value={form.seoTitle} onChange={(e) => setForm({ ...form, seoTitle: e.target.value })} placeholder={form.title || "Template page title"} /></Field>
            <Field label="SEO description (optional)"><textarea maxLength={170} rows={2} value={form.seoDescription} onChange={(e) => setForm({ ...form, seoDescription: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" placeholder="Short description for search results" /></Field>
            <Field label="SEO keywords (comma separated)"><Input maxLength={500} value={form.seoKeywords} onChange={(e) => setForm({ ...form, seoKeywords: e.target.value })} placeholder="poster, invitation, template" /></Field>
          </div>
        </details>
        <Field label="URL">
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            /templates/<Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} placeholder={autoSlug || "gala-night-poster"} />
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Size">
            <select value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} className={select}>
              {sizes.map((s) => (
                <option key={s.key} value={s.key}>{s.key === "A4_LANDSCAPE" ? "A4 landscape" : s.label} — {s.width} × {s.height} {s.unit}</option>
              ))}
              <option value="CUSTOM">Custom size</option>
            </select>
          </Field>
          <Field label="Category">
            <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className={select}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        </div>
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium">Template layout</legend>
          <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
            <input type="radio" name="variant-mode" className="mt-1" checked={form.variantMode === "SIZES"} onChange={() => setForm({ ...form, variantMode: "SIZES", pages: 1 })} />
            <span><strong className="block">One page with size variations</strong><span className="text-xs text-muted-foreground">Design alternate dimensions of the same page. Customers enter the fields once and choose a size at download.</span></span>
          </label>
          <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
            <input type="radio" name="variant-mode" className="mt-1" checked={form.variantMode === "PAGES"} onChange={() => setForm({ ...form, variantMode: "PAGES" })} />
            <span><strong className="block">Multiple pages at one size</strong><span className="text-xs text-muted-foreground">Create a multi-page design such as a brochure, menu or programme. Customers can select pages at download.</span></span>
          </label>
        </fieldset>
        {form.size === "CUSTOM" && (
          <div className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
            <Field label="Width">
              <Input type="number" min={1} max={form.customUnit === "mm" ? 2000 : 10000} step="any" value={form.customWidth} onChange={(e) => setForm({ ...form, customWidth: e.target.value })} />
            </Field>
            <Field label="Height">
              <Input type="number" min={1} max={form.customUnit === "mm" ? 2000 : 10000} step="any" value={form.customHeight} onChange={(e) => setForm({ ...form, customHeight: e.target.value })} />
            </Field>
            <Field label="Unit">
              <select value={form.customUnit} onChange={(e) => setForm({ ...form, customUnit: e.target.value as "mm" | "px" })} className={select}>
                <option value="mm">Millimetres (mm)</option>
                <option value="px">Pixels (px)</option>
              </select>
            </Field>
            <Field label="Size name (optional)">
              <Input value={form.customLabel} maxLength={60} onChange={(e) => setForm({ ...form, customLabel: e.target.value })} placeholder="e.g. Square label" />
            </Field>
          </div>
        )}
        {form.variantMode === "PAGES" && <Field label="Number of pages">
          <Input type="number" min={1} max={32} value={form.pages} onChange={(e) => setForm({ ...form, pages: Math.max(1, Math.min(32, Number(e.target.value) || 1)) })} />
        </Field>}
        <p className="text-xs text-muted-foreground">The template opens in the builder as a draft.</p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={create} disabled={busy || form.title.trim().length < 3}>{busy ? "Creating…" : "Create & open builder"}</Button></div>
      </div>
    </Modal>
  );
}

const STATUS_STYLE: Record<string, string> = {
  PUBLISHED: "bg-success-soft text-success",
  DRAFT: "bg-secondary text-secondary-foreground",
  ARCHIVED: "bg-muted text-muted-foreground",
};

/** One template in the admin grid: live design preview, status, price and actions. */
function TemplateTile({ tpl: t, onFeature, onBuilder, onDuplicate, onRestore, onEdit, onPublish, onArchive, onDelete }: {
  tpl: AdminTpl;
  onFeature: () => void; onBuilder: () => void; onDuplicate: () => void; onRestore: () => void; onEdit: () => void; onPublish: () => void; onArchive: () => void; onDelete: () => void;
}) {
  // Published preview image when there is one; otherwise draw the draft with the design renderer.
  const hasImage = !!t.previewUrl && !t.previewUrl.endsWith("placeholder.svg");
  const draftSvg = useMemo(() => {
    const doc = t.design?.document;
    if (hasImage || !doc || (doc as { schemaVersion?: number }).schemaVersion !== 1) return null;
    try {
      const fields = t.design?.fields ?? [];
      return renderSvg(applyFields(doc, fields, defaultValues(fields)), { page: 0, imageResolver: imageUrl });
    } catch {
      return null;
    }
  }, [t.design, hasImage]);
  const pending = !!t.hasUnpublishedChanges;
  // Publish a never-published draft, or push newer edits live.
  const canPublish = (t.hasDraft && t.status !== "PUBLISHED") || (pending && t.status === "PUBLISHED");
  const action = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors";

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[5px] border border-border bg-card shadow-card transition-shadow hover:shadow-float">
      {/* Preview */}
      <div className="relative">
        <button type="button" onClick={onBuilder} className="flex aspect-[4/5] w-full items-center justify-center bg-surface px-5 pt-12 pb-5" aria-label={`Open ${t.title} in the builder`}>
          {/* Fixed-size holder: every design is scaled to fit, whatever its shape. */}
          <div className="flex size-full items-center justify-center transition-transform duration-300 group-hover:-translate-y-1">
            {hasImage ? (
              <img src={t.previewUrl!} alt="" className="max-h-full max-w-full rounded-md object-contain shadow-card" />
            ) : draftSvg ? (
              // Safe: schema-validated document; the renderer escapes every value.
              <div className="flex size-full items-center justify-center [&>svg]:block [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full [&>svg]:rounded-md [&>svg]:bg-white [&>svg]:shadow-card" dangerouslySetInnerHTML={{ __html: draftSvg }} />
            ) : (
              <div className="grid size-full place-items-center rounded-md border border-dashed border-border bg-white text-xs text-muted-foreground">No design yet</div>
            )}
          </div>
        </button>
        <span className={`absolute top-3 left-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${t.deletedAt ? "bg-destructive/10 text-destructive" : STATUS_STYLE[t.status] ?? STATUS_STYLE.DRAFT}`}>
          {t.deletedAt ? "Deleted" : t.status.charAt(0) + t.status.slice(1).toLowerCase()}
        </span>
        {pending && t.status === "PUBLISHED" && (
          <span className="absolute top-3 left-[6.5rem] rounded-full bg-warning/10 px-2.5 py-0.5 text-[11px] font-medium text-warning">Unpublished changes</span>
        )}
        {!t.deletedAt && <button
          type="button"
          onClick={onFeature}
          title={t.isFeatured ? "Featured — click to unfeature" : "Feature on the homepage"}
          aria-pressed={t.isFeatured}
          className={`absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-full shadow-sm transition-colors ${t.isFeatured ? "bg-primary text-primary-foreground" : "bg-white text-muted-foreground hover:text-primary-text"}`}
        >
          <Star className={`size-4 ${t.isFeatured ? "fill-current" : ""}`} />
        </button>}
      </div>

      {/* Details */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="grid gap-0.5">
          <h3 className="flex min-w-0 items-start gap-1.5 text-sm font-semibold leading-snug">
            <button type="button" onClick={onEdit} title="Template settings" className="line-clamp-2 min-w-0 flex-1 break-words text-left hover:text-primary-text hover:underline">{t.title}</button>
            {t.isPrivate && <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Private (invite only)" />}
          </h3>
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            <span>{t.category?.name ?? "No category"}</span>·
            <span className={t.access === "FREE" ? "font-medium text-success" : "font-medium text-foreground"}>{t.access === "FREE" ? "Free" : formatKsh(t.priceCents)}</span>·
            <span className="inline-flex items-center gap-1"><Eye className="size-3" />{t.viewCount ?? 0}</span>
          </p>
        </div>

        <div className="mt-auto grid gap-2.5 border-t border-border/70 pt-3">
          {t.deletedAt ? <button type="button" onClick={onRestore} className={`${action} w-full justify-center rounded-[5px] bg-primary text-primary-foreground hover:bg-primary-hover`}><RotateCcw className="size-3.5" /> Restore template</button> : <>
            <div className={`grid ${canPublish ? "grid-cols-2" : "grid-cols-1"} gap-2`}>
              <button type="button" onClick={onBuilder} className={`${action} min-w-0 justify-center rounded-[5px] bg-primary px-2 text-primary-foreground hover:bg-primary-hover`}><Wand2 className="size-3.5 shrink-0" /> Builder</button>
              {canPublish && <button type="button" onClick={onPublish} title={t.status === "PUBLISHED" ? "Publish changes" : "Publish template"} className={`${action} min-w-0 justify-center rounded-[5px] bg-success-soft px-2 text-success hover:bg-success hover:text-white`}><Rocket className="size-3.5 shrink-0" /><span className="truncate">{t.status === "PUBLISHED" ? "Publish changes" : "Publish"}</span></button>}
            </div>
            <div className="grid grid-cols-2 gap-1.5 border-t border-border/50 pt-2">
              <button type="button" onClick={onDuplicate} className={`${action} justify-center rounded-[5px] border border-border px-2 text-muted-foreground hover:bg-secondary hover:text-foreground`} title="Duplicate template"><Copy className="size-3.5 shrink-0" /> Duplicate</button>
              {t.status !== "ARCHIVED" ? <button type="button" onClick={onArchive} className={`${action} justify-center rounded-[5px] border border-border px-2 text-muted-foreground hover:bg-secondary hover:text-destructive`} title="Deactivate template"><Archive className="size-3.5 shrink-0" /> Deactivate</button> : <span />}
              <button type="button" onClick={onEdit} className={`${action} justify-center rounded-[5px] border border-border px-2 text-muted-foreground hover:bg-secondary hover:text-foreground`}>Edit</button>
              <button type="button" onClick={onDelete} className={`${action} justify-center rounded-[5px] border border-border px-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive`}>Delete</button>
            </div>
          </>}
        </div>
      </div>
    </article>
  );
}
