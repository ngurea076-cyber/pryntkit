"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@pryntkit/ui/components/dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useBuilderEndpoints } from "./builder-endpoints";

export interface TemplateAsset {
  id: string;
  name: string;
  width: number;
  height: number;
  url: string;
}

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 10 * 1024 * 1024;

async function uploadAsset(file: File, base: string): Promise<TemplateAsset> {
  const body = new FormData();
  body.append("file", file);
  // Multipart: the browser sets the boundary; same-origin cookies authenticate the request.
  const res = await fetch(`/api/v1${base}`, { method: "POST", body, credentials: "same-origin" });
  const json = (await res.json().catch(() => null)) as (TemplateAsset & { message?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.message ?? `Upload failed (${res.status})`);
  return json;
}

/**
 * Pick artwork for a template: upload images from this computer or reuse earlier uploads.
 * Uploaded files are cleaned server-side (re-encoded, metadata removed) and stored in the
 * configured storage (local disk in development, R2/S3 in production).
 */
export function AssetPicker({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; onPick: (a: TemplateAsset) => void }) {
  const qc = useQueryClient();
  const { assetsBase } = useBuilderEndpoints();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const library = useQuery({
    queryKey: ["template-assets", assetsBase],
    queryFn: () => apiFetch<{ data: TemplateAsset[] }>(assetsBase),
    enabled: open,
  });

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setBusy(true);
    try {
      let last: TemplateAsset | null = null;
      for (const file of [...files].slice(0, 10)) {
        if (!ACCEPT.split(",").includes(file.type)) throw new Error(`${file.name}: use JPG, PNG or WebP`);
        if (file.size > MAX_BYTES) throw new Error(`${file.name}: images must be 10 MB or smaller`);
        last = await uploadAsset(file, assetsBase);
      }
      await qc.invalidateQueries({ queryKey: ["template-assets", assetsBase] });
      // A single upload is placed straight away; several go to the library to choose from.
      if (last && files.length === 1) {
        onPick(last);
        onOpenChange(false);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(a: TemplateAsset) {
    if (!confirm(`Delete "${a.name}" from the library?`)) return;
    try {
      await apiFetch(`${assetsBase}/${a.id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["template-assets", assetsBase] });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Choose an image</DialogTitle>
          <DialogDescription>Upload from your computer or reuse an image from the template library. JPG, PNG (transparency kept) or WebP, up to 10 MB.</DialogDescription>
        </DialogHeader>

        <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" aria-label="Upload images" onChange={(e) => void onFiles(e.target.files)} />
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void onFiles(e.dataTransfer.files);
          }}
          className="flex h-28 flex-col items-center justify-center gap-2 rounded-md border border-dashed bg-surface text-sm text-muted-foreground hover:border-ink/40 hover:text-foreground disabled:opacity-60"
        >
          <Upload className="size-5" aria-hidden />
          {busy ? "Uploading…" : "Upload from this computer (or drop files here)"}
        </button>
        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="grid gap-2">
          <p className="text-sm font-medium">Template image library</p>
          {library.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
          {library.data?.data.length === 0 && <p className="text-sm text-muted-foreground">No images yet. Upload one above.</p>}
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {library.data?.data.map((a) => (
              <li key={a.id} className="group relative">
                <button
                  type="button"
                  onClick={() => {
                    onPick(a);
                    onOpenChange(false);
                  }}
                  className="grid w-full gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ink/40"
                >
                  <span className="flex aspect-square items-center justify-center rounded-md bg-surface p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element -- template asset thumbnail */}
                    <img src={`${a.url}?size=thumb`} alt="" className="max-h-full max-w-full object-contain" />
                  </span>
                  <span className="truncate text-xs">{a.name}</span>
                  <span className="text-[11px] text-muted-foreground">{a.width} × {a.height}px</span>
                </button>
                <Button
                  size="icon"
                  variant="secondary"
                  className="absolute top-1 right-1 size-7 opacity-0 group-hover:opacity-100 focus:opacity-100"
                  aria-label={`Delete ${a.name}`}
                  onClick={() => void remove(a)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
