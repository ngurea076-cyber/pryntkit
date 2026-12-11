import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { api, apiUpload } from "@/lib/api";
import { prepareImageUpload } from "@/lib/image-upload";
import { Button, Input } from "@/components/ui";
import { errorText, Field, Modal } from "./shared";

export interface EditableTemplate {
  id: string; slug: string; title: string; description?: string; status: string; access: string; priceCents: number;
  isFeatured: boolean; featuredRank?: number | null; isPrivate: boolean; tags?: string[]; categoryId?: string;
  layoutMode?: "SIZES" | "PAGES";
  seoTitle?: string | null; seoDescription?: string | null; seoKeywords?: string | null;
  previewUrl: string | null; uploadedThumbnailUrl?: string | null;
}
interface Share { id: string; email: string; permission: "VIEW" | "USE"; expiresAt: string | null; revokedAt: string | null }

const select = "rounded-xl border border-border px-3 py-2 text-sm";

/** Full template settings (port of the old edit dialog): details, pricing, status, listing thumbnail and invite-only sharing. */
export function EditTemplateDialog({ tpl, cats, onClose, onDone }: { tpl: EditableTemplate; cats: { id: string; name: string }[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    title: tpl.title,
    slug: tpl.slug,
    description: tpl.description ?? "",
    seoTitle: tpl.seoTitle ?? "",
    seoDescription: tpl.seoDescription ?? "",
    seoKeywords: tpl.seoKeywords ?? "",
    access: tpl.access,
    priceKes: Math.round(tpl.priceCents / 100),
    status: tpl.status,
    category_id: tpl.categoryId ?? cats[0]?.id ?? "",
    is_featured: tpl.isFeatured,
    featured_rank: tpl.featuredRank ?? "",
    is_private: tpl.isPrivate,
    tags: (tpl.tags ?? []).join(", "),
    layoutMode: tpl.layoutMode ?? "PAGES",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF({ ...f, [k]: v });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/admin/templates/${tpl.id}`, {
        title: f.title.trim(),
        slug: f.slug.trim(),
        description: f.description.trim(),
        seo_title: f.seoTitle.trim() || null,
        seo_description: f.seoDescription.trim() || null,
        seo_keywords: f.seoKeywords.trim() || null,
        access: f.access,
        price_cents: f.access === "FREE" ? 0 : Math.round(Number(f.priceKes) * 100),
        status: f.status,
        category_id: f.category_id,
        is_private: f.is_private,
        is_featured: f.is_private ? false : f.is_featured,
        featured_rank: f.is_featured && f.featured_rank !== "" ? Number(f.featured_rank) : null,
        tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
        layout_mode: f.layoutMode,
      });
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <Modal title="Edit template" onClose={onClose} wide>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid h-fit gap-3">
          <Field label="Title"><Input value={f.title} maxLength={120} onChange={(e) => set("title", e.target.value)} /></Field>
          <Field label="URL">
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              /templates/<Input value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} />
            </div>
          </Field>
          {f.slug !== tpl.slug && <p className="-mt-1 text-xs text-muted-foreground">The old URL /templates/{tpl.slug} will keep working (it redirects here).</p>}
          <Field label="Description">
            <textarea rows={4} maxLength={2000} value={f.description} onChange={(e) => set("description", e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
          </Field>
          <Field label="Template layout">
            <select value={f.layoutMode} onChange={(e) => set("layoutMode", e.target.value as "SIZES" | "PAGES")} className={select}>
              <option value="SIZES">One page with size variations</option>
              <option value="PAGES">Multiple pages at one size</option>
            </select>
            <p className="mt-1 text-xs text-muted-foreground">Size variations are separately arranged layouts that share customer fields. Multi-page templates keep one fixed size. Switching may be blocked if the current design already has conflicting pages or variations.</p>
          </Field>
          <details className="rounded-xl border border-border px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">Search engine details</summary>
            <div className="mt-3 grid gap-3">
              <Field label="SEO title"><Input maxLength={70} value={f.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} /></Field>
              <Field label="SEO description"><textarea maxLength={170} rows={2} value={f.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" /></Field>
              <Field label="SEO keywords (comma separated)"><Input maxLength={500} value={f.seoKeywords} onChange={(e) => set("seoKeywords", e.target.value)} /></Field>
            </div>
          </details>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Access">
              <select value={f.access} onChange={(e) => set("access", e.target.value)} className={select}><option value="FREE">Free</option><option value="PREMIUM">Premium</option></select>
            </Field>
            <Field label="Price (KES, 7-day access)"><Input type="number" min={0} value={f.priceKes} disabled={f.access === "FREE"} onChange={(e) => set("priceKes", Number(e.target.value))} /></Field>
            <Field label="Status">
              <select value={f.status} onChange={(e) => set("status", e.target.value)} className={select}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select>
            </Field>
          </div>
          <Field label="Category">
            <select value={f.category_id} onChange={(e) => set("category_id", e.target.value)} className={select}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_private} onChange={(e) => set("is_private", e.target.checked)} /> Private (invite only — hidden from the marketplace)</label>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.is_featured && !f.is_private} disabled={f.is_private} onChange={(e) => set("is_featured", e.target.checked)} /> Featured on the homepage</label>
            {f.is_featured && !f.is_private && (
              <Input aria-label="Featured position" type="number" min={1} placeholder="Position" className="w-28" value={f.featured_rank} onChange={(e) => set("featured_rank", e.target.value === "" ? "" : Number(e.target.value))} />
            )}
          </div>
          <Field label="Tags (comma separated)"><Input value={f.tags} onChange={(e) => set("tags", e.target.value)} placeholder="wedding, gold, elegant" /></Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save} disabled={busy || f.title.trim().length < 3}>{busy ? "Saving…" : "Save"}</Button></div>
        </div>
        <div className="grid h-fit gap-6">
          <Thumbnail tpl={tpl} />
          {f.is_private && <Sharing templateId={tpl.id} />}
        </div>
      </div>
    </Modal>
  );
}

/** Square (1:1) listing thumbnail; the server centre-crops anything else to 1200 × 1200. */
function Thumbnail({ tpl }: { tpl: EditableTemplate }) {
  const input = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState(tpl.uploadedThumbnailUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  async function upload(file: File) {
    setMsg(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setMsg({ kind: "error", text: "Use a JPG, PNG or WebP image." });
    setBusy(true);
    try {
      // Shared hosts often enforce a smaller PHP upload limit than Laravel's 10 MB rule.
      // Resize/re-encode in the browser so large camera images arrive well below that limit.
      const prepared = await prepareImageUpload(file, { maxDimension: 1800, targetBytes: 850_000, maxUploadBytes: 1_500_000 });
      const body = new FormData();
      body.append("file", prepared);
      const r = await apiUpload<{ thumbnailUrl: string; cropped: boolean }>(`/admin/templates/${tpl.id}/thumbnail`, body);
      setCurrent(r.thumbnailUrl);
      setMsg({ kind: "info", text: r.cropped ? "Saved. The image wasn't square, so it was centre-cropped to 1:1." : "Saved." });
    } catch (e) {
      setMsg({ kind: "error", text: errorText(e) });
    }
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    try {
      await api.del(`/admin/templates/${tpl.id}/thumbnail`);
      setCurrent(null);
      setMsg({ kind: "info", text: "Removed. Listings show the design preview again." });
    } catch (e) {
      setMsg({ kind: "error", text: errorText(e) });
    }
    setBusy(false);
  }

  return (
    <section className="grid gap-2">
      <p className="text-sm font-medium">Listing thumbnail (1:1)</p>
      <div className="flex gap-3">
        <div className="flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface">
          {current || tpl.previewUrl ? (
            <img src={current ?? tpl.previewUrl!} alt="Listing thumbnail" className={current ? "size-full object-cover" : "max-h-full max-w-full object-contain p-2"} />
          ) : null}
        </div>
        <div className="grid content-start gap-2 text-xs text-muted-foreground">
          <p>Optional square image for catalogue cards. Without one, cards show the design preview.</p>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ""; }} />
          <div className="flex gap-2">
            <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}><ImagePlus className="size-4" /> {current ? "Replace" : "Upload"}</Button>
            {current && <Button variant="ghost" disabled={busy} onClick={() => void remove()} aria-label="Remove thumbnail"><Trash2 className="size-4" /></Button>}
          </div>
        </div>
      </div>
      {msg && <p className={`text-xs ${msg.kind === "error" ? "text-destructive" : "text-success"}`}>{msg.text}</p>}
    </section>
  );
}

/** Invite-only access for a private template (port of the old share dialog). */
function Sharing({ templateId }: { templateId: string }) {
  const [shares, setShares] = useState<Share[]>([]);
  const [email, setEmail] = useState("");
  const [permission, setPermission] = useState<"USE" | "VIEW">("USE");
  const [expires, setExpires] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = () => api.get<Share[]>(`/admin/templates/${templateId}/shares`).then(setShares).catch((e) => setError(errorText(e)));
  useEffect(() => { void load(); }, [templateId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function invite() {
    setError(null);
    try {
      await api.post(`/admin/templates/${templateId}/shares`, { email, permission, expires_at: expires ? new Date(`${expires}T23:59:59+03:00`).toISOString() : null });
      setEmail("");
      setExpires("");
      void load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  const active = shares.filter((s) => !s.revokedAt);
  return (
    <section className="grid gap-2">
      <p className="text-sm font-medium">Invite people</p>
      <p className="text-xs text-muted-foreground">Private templates are only open to the emails you invite.</p>
      <Input type="email" placeholder="client@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-full border bg-white p-1" role="radiogroup" aria-label="Permission">
          {(["USE", "VIEW"] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={permission === p} onClick={() => setPermission(p)}
              className={`rounded-full px-3 py-1 text-xs ${permission === p ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
              {p === "USE" ? "Can use" : "View only"}
            </button>
          ))}
        </div>
        <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="h-9 rounded-xl border border-border px-2 text-xs" aria-label="Access ends (optional)" title="Access ends (optional)" />
        <Button onClick={() => void invite()} disabled={!email.includes("@")}>Invite</Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <ul className="grid gap-1">
        {active.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-xs">
            <span className="min-w-0 truncate">{s.email} · {s.permission === "USE" ? "can use" : "view only"}{s.expiresAt ? ` · until ${new Date(s.expiresAt).toLocaleDateString("en-KE")}` : ""}</span>
            <button type="button" className="text-muted-foreground hover:text-destructive" aria-label={`Revoke access for ${s.email}`}
              onClick={async () => { await api.del(`/admin/templates/${templateId}/shares/${s.id}`).catch((e) => setError(errorText(e))); void load(); }}>
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
        {active.length === 0 && <li className="text-xs text-muted-foreground">No one invited yet.</li>}
      </ul>
    </section>
  );
}
