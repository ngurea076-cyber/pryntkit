"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { ExternalLink, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AiWrite } from "@/components/ai/ai-write";
import { ApiError, apiFetch } from "@/lib/api";
import { ImageUpload, slugify } from "./content-shared";

export interface AdminBlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  coverUrl: string | null;
  body: string;
  status: "DRAFT" | "PUBLISHED";
  publishedAt: string | null;
}

/** Create or edit a blog article (Admin → Blog). */
export function BlogEditor({ post, categories, canEdit }: { post?: AdminBlogPost; categories: string[]; canEdit: boolean }) {
  const router = useRouter();
  const [f, setF] = useState(() => ({
    title: post?.title ?? "",
    slug: post?.slug ?? "",
    excerpt: post?.excerpt ?? "",
    category: post?.category ?? "",
    coverUrl: post?.coverUrl ?? null,
    body: post?.body ?? "",
    status: post?.status ?? ("DRAFT" as const),
    publishedAt: post?.publishedAt ? post.publishedAt.slice(0, 10) : "",
  }));
  const [slugFollowsTitle, setSlugFollowsTitle] = useState(!post);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  async function save(status: "DRAFT" | "PUBLISHED") {
    setBusy(true);
    setMessage(null);
    const body = JSON.stringify({
      title: f.title,
      slug: f.slug,
      excerpt: f.excerpt,
      category: f.category,
      coverUrl: f.coverUrl,
      body: f.body,
      status,
      publishedAt: f.publishedAt ? new Date(`${f.publishedAt}T09:00:00+03:00`).toISOString() : null,
    });
    try {
      if (post) {
        await apiFetch(`/admin/blog/${post.id}`, { method: "PATCH", body });
        setF((s) => ({ ...s, status }));
        setMessage({ kind: "ok", text: status === "PUBLISHED" ? "Published. It appears on the blog within about 30 seconds." : "Saved as draft." });
        router.refresh();
      } else {
        const created = await apiFetch<{ id: string }>("/admin/blog", { method: "POST", body });
        router.push(`/admin/blog/${created.id}` as never);
      }
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof ApiError ? e.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!post || !window.confirm(`Delete “${post.title}”? This can't be undone.`)) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/blog/${post.id}`, { method: "DELETE" });
      router.push("/admin/blog" as never);
      router.refresh();
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof ApiError ? e.message : "Couldn't delete" });
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={!canEdit || busy} className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="grid content-start gap-5">
        <Field label="Title">
          <Input
            value={f.title}
            maxLength={160}
            onChange={(e) => {
              set("title", e.target.value);
              if (slugFollowsTitle) set("slug", slugify(e.target.value));
            }}
          />
        </Field>
        <Field label="Summary (shown on cards and in search results)">
          <Textarea rows={2} value={f.excerpt} maxLength={400} onChange={(e) => set("excerpt", e.target.value)} />
          <AiWrite
            context={{ purpose: "builder", templateTitle: f.title, category: f.category, fieldLabel: "Blog article summary", currentValue: f.excerpt, maxLength: 220, maxLines: 2 }}
            onApply={(t) => set("excerpt", t)}
          />
        </Field>
        <Field label="Article">
          <Textarea rows={18} value={f.body} maxLength={50000} onChange={(e) => set("body", e.target.value)} className="font-mono text-[13px] leading-relaxed" />
          <span className="text-xs font-normal text-muted-foreground">
            Leave a blank line between paragraphs. Start a line with <code>## </code> for a heading, <code>- </code> for a bullet, or <code>&gt; </code> for a big pull
            quote.
          </span>
        </Field>
      </div>

      <aside className="grid content-start gap-5">
        <div className="grid gap-3 rounded-2xl border bg-white p-4">
          <p className="text-sm">
            Status: <span className="font-medium">{f.status === "PUBLISHED" ? "Published" : "Draft"}</span>
          </p>
          <div className="grid gap-2">
            <Button type="button" onClick={() => save("PUBLISHED")} loading={busy}>
              {f.status === "PUBLISHED" ? "Update" : "Publish"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => save("DRAFT")}>
              {f.status === "PUBLISHED" ? "Unpublish (save as draft)" : "Save draft"}
            </Button>
          </div>
          {message && <p className={message.kind === "ok" ? "text-sm text-success" : "text-sm text-destructive"}>{message.text}</p>}
          {post && f.status === "PUBLISHED" && (
            <Link href={`/blog/${post.slug}` as never} target="_blank" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              View on site <ExternalLink className="size-3.5" />
            </Link>
          )}
        </div>
        <Field label="Category">
          <Input list="blog-categories" value={f.category} maxLength={40} onChange={(e) => set("category", e.target.value)} placeholder="e.g. Posters" />
          <datalist id="blog-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="URL">
          <Input
            value={f.slug}
            maxLength={100}
            onChange={(e) => {
              setSlugFollowsTitle(false);
              set("slug", slugify(e.target.value));
            }}
          />
          <span className="text-xs font-normal text-muted-foreground">/blog/{f.slug || "…"}</span>
        </Field>
        <Field label="Publish date (optional)">
          <Input type="date" value={f.publishedAt} onChange={(e) => set("publishedAt", e.target.value)} />
        </Field>
        <ImageUpload label="Cover image" value={f.coverUrl} onChange={(url) => set("coverUrl", url)} aspect="aspect-video" />
        {post && (
          <Button type="button" variant="ghost" className="w-fit text-destructive" onClick={remove}>
            <Trash2 /> Delete article
          </Button>
        )}
      </aside>
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}
