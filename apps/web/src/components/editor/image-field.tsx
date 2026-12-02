"use client";

import { type DesignDocument, type ImageValue, parseImageValue } from "@pryntkit/design-schema";
import { Button } from "@pryntkit/ui/components/button";
import { Label } from "@pryntkit/ui/components/primitives";
import { cn } from "@pryntkit/ui/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FlipHorizontal2, ImagePlus, RotateCw, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";

interface UploadInfo {
  id: string;
  width: number;
  height: number;
}

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 10 * 1024 * 1024;

/** Where photos go. Signed-in customers use their library; event attendees upload to their poster. */
export interface UploadTarget {
  uploadUrl: string;
  contentUrl: (id: string, size: "full" | "thumb") => string;
  /** null: no "recent uploads" library. */
  libraryUrl: `/${string}` | null;
}

const ACCOUNT_UPLOADS: UploadTarget = {
  uploadUrl: "/api/v1/uploads",
  contentUrl: (id, size) => `/api/v1/uploads/${id}/content${size === "thumb" ? "?size=thumb" : ""}`,
  libraryUrl: "/uploads",
};

async function uploadFile(file: File, url: string): Promise<UploadInfo> {
  const body = new FormData();
  body.append("file", file);
  // multipart: let the browser set the Content-Type boundary.
  const res = await fetch(url, { method: "POST", body, credentials: "same-origin" });
  const json = (await res.json().catch(() => null)) as (UploadInfo & { message?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.message ?? `Upload failed (${res.status})`);
  return json;
}

/** Effective print resolution of the photo inside its frame (null for screen designs). */
function effectiveDpi(doc: DesignDocument, elementId: string, img: ImageValue, upload: UploadInfo | undefined): number | null {
  if (doc.physical.unit !== "mm" || !upload) return null;
  const el = doc.pages.flatMap((p) => p.elements).find((e) => e.id === elementId);
  if (!el) return null;
  const sideways = img.rotate === 90 || img.rotate === 270;
  const aspect = (sideways ? upload.height / upload.width : upload.width / upload.height);
  const frameAspect = el.width / el.height;
  // Fraction of the photo's (rotated) width visible across the frame.
  const fillsWidth = aspect < frameAspect;
  const shownWidth = (fillsWidth ? el.width : el.height * aspect) * img.zoom;
  const visiblePixels = (sideways ? upload.height : upload.width) * (el.width / shownWidth);
  const frameInches = ((el.width / doc.canvas.width) * doc.physical.width) / 25.4;
  return Math.round(visiblePixels / frameInches);
}

export function ImageField({
  value,
  onChange,
  document,
  elementId,
  invalid,
  target = ACCOUNT_UPLOADS,
  signInHref,
}: {
  value: string;
  onChange: (value: string) => void;
  document: DesignDocument;
  elementId: string;
  invalid?: boolean;
  target?: UploadTarget;
  /** Guest editor: photos need an account, so link to sign-in instead of the uploader. */
  signInHref?: string;
}) {
  const id = useId();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const img = parseImageValue(value);

  const [lastUpload, setLastUpload] = useState<UploadInfo | null>(null);
  const library = useQuery({
    queryKey: ["uploads", target.libraryUrl],
    queryFn: () => apiFetch<{ data: UploadInfo[] }>(target.libraryUrl!),
    enabled: target.libraryUrl !== null && !signInHref,
  });
  const current = img ? (library.data?.data.find((u) => u.id === img.upload) ?? (lastUpload?.id === img.upload ? lastUpload : undefined)) : undefined;

  const set = (patch: Partial<ImageValue>) => {
    if (!img) return;
    onChange(JSON.stringify({ ...img, ...patch }));
  };
  const choose = (u: UploadInfo) =>
    onChange(JSON.stringify({ upload: u.id, zoom: 1, x: 0, y: 0, rotate: 0, flipX: false, aspect: u.width / u.height }));

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!ACCEPT.split(",").includes(file.type)) return setError("Use a JPG, PNG or WebP image.");
    if (file.size > MAX_BYTES) return setError("Images must be 10 MB or smaller.");
    setBusy(true);
    try {
      const uploaded = await uploadFile(file, target.uploadUrl);
      setLastUpload(uploaded);
      if (target.libraryUrl) await qc.invalidateQueries({ queryKey: ["uploads", target.libraryUrl] });
      choose(uploaded);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const dpi = img ? effectiveDpi(document, elementId, img, current) : null;

  if (signInHref) {
    return (
      <p className="rounded-md bg-surface p-3 text-sm">
        <a href={signInHref} className="font-medium underline underline-offset-4">
          Sign in
        </a>{" "}
        to add your own photo. Your other changes are kept.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      <input ref={input} id={`${id}-file`} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />

      {img ? (
        <div className="grid gap-3 rounded-md bg-surface p-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated upload thumbnail */}
            <img src={target.contentUrl(img.upload, "thumb")} alt="" className="size-14 rounded object-cover" />
            <div className="flex flex-1 flex-wrap gap-1">
              <Button type="button" size="sm" variant="ghost" onClick={() => set({ rotate: (((img.rotate + 90) % 360) as ImageValue["rotate"]) })} aria-label="Rotate 90 degrees">
                <RotateCw />
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => set({ flipX: !img.flipX })} aria-pressed={img.flipX} aria-label="Flip horizontally">
                <FlipHorizontal2 />
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => input.current?.click()} loading={busy}>
                Replace
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => onChange("")} aria-label="Remove photo">
                <Trash2 />
              </Button>
            </div>
          </div>
          {(
            [
              ["zoom", "Zoom", 1, 3, 0.01],
              ["x", "Left / right", -1, 1, 0.01],
              ["y", "Up / down", -1, 1, 0.01],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <div key={key} className="grid gap-1">
              <Label htmlFor={`${id}-${key}`} className="text-xs text-muted-foreground">
                {label}
              </Label>
              <input
                id={`${id}-${key}`}
                type="range"
                min={min}
                max={max}
                step={step}
                value={img[key]}
                onChange={(e) => set({ [key]: Number(e.target.value) })}
                className="accent-ink"
              />
            </div>
          ))}
          {dpi !== null && dpi < 150 && (
            <p className="text-xs text-warning">
              This photo is about {dpi} DPI at this size and may look blurry when printed. Use a larger photo or zoom out.
            </p>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className={cn(
            "flex h-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed bg-surface text-sm text-muted-foreground transition-colors hover:border-ink/40 hover:text-foreground disabled:opacity-60",
            invalid && "border-destructive",
          )}
        >
          <ImagePlus className="size-5" aria-hidden />
          {busy ? "Uploading…" : "Upload a photo (JPG, PNG or WebP, up to 10 MB)"}
        </button>
      )}

      {!img && library.data && library.data.data.length > 0 && (
        <div className="grid gap-2">
          <p className="text-xs text-muted-foreground">Or choose a recent upload</p>
          <div className="flex flex-wrap gap-2">
            {library.data.data.slice(0, 8).map((u) => (
              <button key={u.id} type="button" onClick={() => choose(u)} className="rounded outline-none focus-visible:ring-2 focus-visible:ring-ink/40">
                {/* eslint-disable-next-line @next/next/no-img-element -- authenticated upload thumbnail */}
                <img src={target.contentUrl(u.id, "thumb")} alt="Recent upload" className="size-12 rounded object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
