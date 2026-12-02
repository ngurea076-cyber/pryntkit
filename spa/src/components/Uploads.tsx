import { useEffect, useRef, useState } from "react";
import { Upload as UploadIcon, X } from "lucide-react";
import { api, ApiError, API_BASE } from "../lib/api";

interface Upload { id: string; thumbUrl: string; url: string }

// Fetch a private image with the session cookie and show it as a blob URL.
function PrivateImg({ src, alt }: { src: string; alt: string }) {
  const [blob, setBlob] = useState<string | null>(null);
  useEffect(() => {
    let revoked = false;
    const base = API_BASE;
    fetch(base + src, { credentials: "include" })
      .then((r) => r.blob())
      .then((b) => { if (!revoked) setBlob(URL.createObjectURL(b)); });
    return () => { revoked = true; };
  }, [src]);
  return blob ? <img src={blob} alt={alt} className="size-full object-cover" /> : <div className="size-full animate-pulse bg-surface" />;
}

export function Uploads() {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function load() {
    setUploads(await api.get<Upload[]>("/me/uploads"));
  }
  useEffect(() => { load(); }, []);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const base = API_BASE;
      // Ensure CSRF cookie, then multipart POST (can't go through the JSON helper).
      await fetch(base + "/sanctum/csrf-cookie", { credentials: "include" });
      const token = document.cookie.match(/XSRF-TOKEN=([^;]*)/)?.[1];
      const res = await fetch(base + "/api/uploads", {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json", ...(token ? { "X-XSRF-TOKEN": decodeURIComponent(token) } : {}) },
        body: form,
      });
      if (!res.ok) throw new ApiError((await res.json().catch(() => ({}))).message ?? "Upload failed", res.status);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Upload failed");
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  }

  async function remove(id: string) {
    await api.del(`/uploads/${id}`);
    load();
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-medium">Brand uploads</h2>
        <button onClick={() => input.current?.click()} disabled={busy} className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm hover:bg-secondary disabled:opacity-60">
          <UploadIcon className="size-4" /> {busy ? "Uploading…" : "Upload image"}
        </button>
        <input ref={input} type="file" accept="image/*" hidden onChange={onFile} />
      </div>
      {error && <p className="mb-2 text-sm text-destructive">{error}</p>}
      {uploads.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">Upload your logo or photos to reuse in designs.</p>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {uploads.map((u) => (
            <div key={u.id} className="group relative aspect-square overflow-hidden rounded-xl border border-border">
              <PrivateImg src={u.thumbUrl} alt="upload" />
              <button onClick={() => remove(u.id)} className="absolute right-1 top-1 hidden rounded-full bg-black/60 p-1 text-white group-hover:block"><X className="size-3" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
