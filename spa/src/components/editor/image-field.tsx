import { type DesignDocument, type ImageValue, parseImageValue } from "@pryntkit/design-schema";
import { Button } from "@pryntkit/ui/components/button";
import { Label } from "@pryntkit/ui/components/primitives";
import { cn } from "@pryntkit/ui/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FlipHorizontal2, ImagePlus, RotateCw, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { apiFetch, apiUpload, apiUrl } from "@/lib/api";

interface UploadInfo {
  id: string;
  width: number;
  height: number;
}

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 8 * 1024 * 1024;
const COMFORTABLE_UPLOAD_BYTES = 1.4 * 1024 * 1024;

/** Where photos go. Signed-in customers use their library; event attendees upload to their poster. */
export interface UploadTarget {
  /** API path for uploads, e.g. "/uploads". */
  uploadUrl: string;
  contentUrl: (id: string, size: "full" | "thumb") => string;
  /** null: no "recent uploads" library. */
  libraryUrl: `/${string}` | null;
}

const ACCOUNT_UPLOADS: UploadTarget = {
  uploadUrl: "/uploads",
  contentUrl: (id, size) => apiUrl(`/uploads/${id}/${size === "thumb" ? "thumb" : "content"}`),
  libraryUrl: "/me/uploads",
};

export const GUEST_UPLOADS: UploadTarget = {
  uploadUrl: "/guest/uploads",
  contentUrl: (id, size) => apiUrl(`/guest/uploads/${id}/${size === "thumb" ? "thumb" : "content"}`),
  libraryUrl: null,
};

async function uploadFile(file: File, url: string): Promise<UploadInfo> {
  const sign = await apiFetch<{ enabled: boolean; id?: string; cloudName?: string; apiKey?: string; timestamp?: number; publicId?: string; signature?: string }>(`${url}/sign`);
  if (sign.enabled && sign.id && sign.cloudName && sign.apiKey && sign.timestamp && sign.publicId && sign.signature) {
    const body = new FormData();
    body.append("file", file);
    body.append("public_id", sign.publicId);
    body.append("timestamp", String(sign.timestamp));
    body.append("api_key", sign.apiKey);
    body.append("signature", sign.signature);
    const response = await fetch(`https://api.cloudinary.com/v1_1/${sign.cloudName}/image/upload`, { method: "POST", body });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message ?? "Cloudinary image upload failed.");
    return apiFetch<UploadInfo>(`${url}/register`, {
      method: "POST",
      body: JSON.stringify({ id: sign.id, public_id: result.public_id, version: result.version, signature: result.signature, width: result.width, height: result.height, bytes: result.bytes, format: result.format }),
    });
  }
  const prepared = await prepareUploadFile(file);
  const body = new FormData();
  body.append("file", prepared);
  // multipart: let the browser set the Content-Type boundary.
  // `url` is an API path such as "/uploads".
  return apiUpload<UploadInfo>(url, body);
}

/** Keep uploads below common shared-hosting PHP limits, while preserving small transparent PNGs. */
async function prepareUploadFile(file: File): Promise<File> {
  if (file.size <= COMFORTABLE_UPLOAD_BYTES) return file;

  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser couldn't prepare the photo. Try a smaller image.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const encode = (quality: number) => new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("This browser couldn't prepare the photo.")), "image/jpeg", quality);
    });
    let compressed = await encode(0.8);
    if (compressed.size > COMFORTABLE_UPLOAD_BYTES) compressed = await encode(0.65);
    if (compressed.size > COMFORTABLE_UPLOAD_BYTES) {
      canvas.width = Math.max(1, Math.round(canvas.width * 0.8));
      canvas.height = Math.max(1, Math.round(canvas.height * 0.8));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      compressed = await encode(0.6);
    }
    if (compressed.size > 2 * 1024 * 1024) throw new Error("This photo is too large for the hosting upload limit. Choose a smaller image.");
    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([compressed], `${baseName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } finally {
    bitmap.close();
  }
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
}: {
  value: string;
  onChange: (value: string) => void;
  document: DesignDocument;
  elementId: string;
  invalid?: boolean;
  target?: UploadTarget;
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
    enabled: target.libraryUrl !== null,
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
    if (file.size > MAX_BYTES) return setError("Images must be 8 MB or smaller.");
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

  return (
    <div className="grid gap-3">
      <input ref={input} id={`${id}-file`} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />

      {img ? (
        <div className="grid gap-3 rounded-md bg-surface p-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated upload thumbnail */}
            <img src={target.contentUrl(img.upload, "thumb")} alt="" className="size-14 rounded object-cover" />
            <div className="flex flex-1 flex-wrap gap-1">
              <Button type="button" size="sm" variant="ghost" onClick={() => set({ rotate: (((img.rotate + 90) % 360) as ImageValue["rotate"]) })} aria-label="Rotate 90 degrees" title="Rotate 90°">
                <RotateCw /> Rotate
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => set({ flipX: !img.flipX })} aria-pressed={img.flipX} aria-label="Flip horizontally" title="Flip horizontally">
                <FlipHorizontal2 /> Flip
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
          {busy ? "Uploading…" : "Upload a photo (JPG, PNG or WebP, up to 8 MB)"}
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
