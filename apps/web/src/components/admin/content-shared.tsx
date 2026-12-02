"use client";

import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import { ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

/**
 * Uploads an image through the template asset library and returns its public URL
 * (served at /api/v1/template-assets/:id/content).
 */
export function ImageUpload({ value, onChange, label, aspect = "aspect-[4/3]" }: { value: string | null; onChange: (url: string | null) => void; label: string; aspect?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setError("Use a JPG, PNG or WebP image.");
    if (file.size > 10 * 1024 * 1024) return setError("Images must be 10 MB or smaller.");
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/v1/admin/template-assets", { method: "POST", body: form, credentials: "same-origin" });
      const body = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (!res.ok || !body?.url) throw new Error(body?.message ?? "Upload failed");
      onChange(body.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{label}</span>
      <div className={cn("relative flex items-center justify-center overflow-hidden rounded-2xl border bg-surface", aspect)}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- admin-uploaded image
          <img src={value} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
            <ImageIcon className="size-6" strokeWidth={1.5} /> No image (placeholder shown)
          </span>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/70">
            <Loader2 className="size-5 animate-spin text-primary" />
          </span>
        )}
      </div>
      <div className="flex gap-2">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        <Button type="button" size="sm" variant="secondary" onClick={() => input.current?.click()} disabled={busy}>
          <Upload /> {value ? "Replace" : "Upload"}
        </Button>
        {value && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>
            <Trash2 /> Remove
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** Save / reset buttons and status for a settings document (PUT/DELETE /admin/settings/:key). */
export function useSetting<T>(key: string, initial: T) {
  const router = useRouter();
  const [value, setValue] = useState<T>(initial);
  const [status, setStatus] = useState<{ kind: "idle" | "saving" | "saved" | "error"; message?: string }>({ kind: "idle" });

  async function save() {
    setStatus({ kind: "saving" });
    try {
      const res = await apiFetch<{ value: T }>(`/admin/settings/${key}`, { method: "PUT", body: JSON.stringify({ value }) });
      setValue(res.value);
      setStatus({ kind: "saved", message: "Saved. The website updates within about 30 seconds." });
      router.refresh();
    } catch (e) {
      setStatus({ kind: "error", message: e instanceof ApiError ? e.message : "Couldn't save" });
    }
  }

  async function reset() {
    if (!window.confirm("Restore the built-in defaults? Your changes will be lost.")) return;
    setStatus({ kind: "saving" });
    try {
      const res = await apiFetch<{ value: T }>(`/admin/settings/${key}`, { method: "DELETE" });
      setValue(res.value);
      setStatus({ kind: "saved", message: "Defaults restored." });
      router.refresh();
    } catch (e) {
      setStatus({ kind: "error", message: e instanceof ApiError ? e.message : "Couldn't reset" });
    }
  }

  return { value, setValue, status, save, reset };
}

export function SaveBar({ status, onSave, onReset, canEdit }: { status: { kind: string; message?: string }; onSave: () => void; onReset?: () => void; canEdit: boolean }) {
  if (!canEdit) return <p className="text-sm text-muted-foreground">You can view these settings but not change them.</p>;
  return (
    <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white/95 p-3 shadow-float backdrop-blur">
      <p className={cn("text-sm", status.kind === "error" ? "text-destructive" : status.kind === "saved" ? "text-success" : "text-muted-foreground")} aria-live="polite">
        {status.message ?? "Changes are saved when you click Save."}
      </p>
      <div className="flex gap-2">
        {onReset && (
          <Button type="button" variant="ghost" onClick={onReset} disabled={status.kind === "saving"}>
            Restore defaults
          </Button>
        )}
        <Button type="button" onClick={onSave} loading={status.kind === "saving"}>
          Save changes
        </Button>
      </div>
    </div>
  );
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
