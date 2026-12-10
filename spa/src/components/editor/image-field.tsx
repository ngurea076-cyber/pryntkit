import { type DesignDocument, type DesignElement, type ImageValue, isInlineImageValue, parseImageValue } from "@pryntkit/design-schema";
import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@pryntkit/ui/components/dialog";
import { cn } from "@pryntkit/ui/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ImagePlus, Minus, Plus, RotateCw, Trash2, Upload, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { apiFetch, apiUpload, apiUrl } from "@/lib/api";
import { isSupportedImage, prepareImageUpload } from "@/lib/image-upload";

interface UploadInfo { id: string; width: number; height: number }
const ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif";
const MAX_SOURCE_BYTES = 30 * 1024 * 1024;
type Frame = Extract<DesignElement, { type: "image" }>;
type Point = { x: number; y: number };
type Gesture = { ids: number[]; points: Point[]; crop: ImageValue };

/** Where photos go. Signed-in customers use their library; guests keep photos in editor memory. */
export interface UploadTarget {
  uploadUrl: string;
  contentUrl: (id: string, size: "full" | "thumb") => string;
  libraryUrl: `/${string}` | null;
  ephemeral?: boolean;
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
  ephemeral: true,
};

async function uploadFile(file: File, url: string): Promise<UploadInfo> {
  const body = new FormData();
  body.append("file", file);
  return apiUpload<UploadInfo>(url, body);
}
async function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read this image."));
    reader.onerror = () => reject(new Error("Could not read this image."));
    reader.readAsDataURL(file);
  });
}
function effectiveDpi(doc: DesignDocument, elementId: string, img: ImageValue, upload: Pick<UploadInfo, "width" | "height"> | undefined): number | null {
  if (doc.physical.unit !== "mm" || !upload) return null;
  const el = doc.pages.flatMap((p) => p.elements).find((e) => e.id === elementId);
  if (!el) return null;
  const sideways = img.rotate === 90 || img.rotate === 270;
  const aspect = sideways ? upload.height / upload.width : upload.width / upload.height;
  const frameAspect = el.width / el.height;
  const shownWidth = ((aspect < frameAspect ? el.width : el.height * aspect) * img.zoom);
  const frameInches = ((el.width / doc.canvas.width) * doc.physical.width) / 25.4;
  return Math.round(( (sideways ? upload.height : upload.width) * (el.width / shownWidth)) / frameInches);
}
function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); }
function distance(a: Point, b: Point) { return Math.hypot(b.x - a.x, b.y - a.y); }
function angle(a: Point, b: Point) { return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; }
function wrapAngle(a: number) { return ((a + 540) % 360) - 180; }

export function ImageField({ value, onChange, document, elementId, invalid, target = ACCOUNT_UPLOADS }: {
  value: string; onChange: (value: string) => void; document: DesignDocument; elementId: string; invalid?: boolean; target?: UploadTarget;
}) {
  const id = useId();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const original = useRef<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [lastUpload, setLastUpload] = useState<UploadInfo | null>(null);
  const img = parseImageValue(value);
  const frame = document.pages.flatMap((p) => p.elements).find((el) => el.id === elementId && el.type === "image") as Frame | undefined;
  const library = useQuery({ queryKey: ["uploads", target.libraryUrl], queryFn: () => apiFetch<{ data: UploadInfo[] }>(target.libraryUrl!), enabled: target.libraryUrl !== null });
  const current = img ? (isInlineImageValue(img) ? { width: img.width, height: img.height } : library.data?.data.find((u) => u.id === img.upload) ?? (lastUpload?.id === img.upload ? lastUpload : undefined)) : undefined;
  const imageSrc = img ? (isInlineImageValue(img) ? img.dataUrl : target.contentUrl(img.upload, "full")) : "";
  const dpi = img ? effectiveDpi(document, elementId, img, current) : null;

  const update = (patch: Partial<ImageValue>) => {
    if (!img) return;
    onChange(JSON.stringify({ ...img, ...patch }));
  };
  const choose = (u: UploadInfo) => {
    const next = JSON.stringify({ upload: u.id, zoom: 1, x: 0, y: 0, rotate: 0, flipX: false, aspect: u.width / u.height });
    original.current = value;
    onChange(next);
    setCropOpen(true);
  };
  const openCrop = () => { original.current = value; setCropOpen(true); };
  const closeCrop = (save: boolean) => {
    if (!save && original.current !== value) onChange(original.current);
    pointers.current.clear(); gesture.current = null; setCropOpen(false);
  };
  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!isSupportedImage(file)) return setError("Use a JPG, PNG, WebP, AVIF or HEIC image.");
    if (file.size > MAX_SOURCE_BYTES) return setError("Images must be 30 MB or smaller before optimization.");
    setBusy(true);
    try {
      const prepared = await prepareImageUpload(file, { maxDimension: 4000, targetBytes: 3 * 1024 * 1024, maxUploadBytes: 8 * 1024 * 1024 });
      if (target.ephemeral) {
        const bitmap = await createImageBitmap(prepared);
        const { width, height } = bitmap;
        bitmap.close();
        const dataUrl = await toDataUrl(prepared);
        onChange(JSON.stringify({ dataUrl, width, height, zoom: 1, x: 0, y: 0, rotate: 0, flipX: false, aspect: width / height }));
        original.current = value; setCropOpen(true);
      } else {
        const uploaded = await uploadFile(prepared, target.uploadUrl);
        setLastUpload(uploaded);
        if (target.libraryUrl) void qc.invalidateQueries({ queryKey: ["uploads", target.libraryUrl] });
        choose(uploaded);
      }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  const getGeometry = (crop: ImageValue) => {
    if (!frame) return { shownW: 0, shownH: 0, maxX: 0, maxY: 0 };
    const sideways = crop.rotate === 90 || crop.rotate === 270;
    const aspect = crop.aspect ?? frame.width / frame.height;
    const displayAspect = sideways ? 1 / aspect : aspect;
    const frameAspect = frame.width / frame.height;
    const fillWidth = frame.fit === "cover" ? displayAspect < frameAspect : displayAspect > frameAspect;
    const shownW = (fillWidth ? frame.width : frame.height * displayAspect) * crop.zoom;
    const shownH = (fillWidth ? frame.width / displayAspect : frame.height) * crop.zoom;
    return { shownW, shownH, maxX: Math.max(0, (shownW - frame.width) / 2), maxY: Math.max(0, (shownH - frame.height) / 2) };
  };
  const setCrop = (crop: ImageValue) => onChange(JSON.stringify(crop));
  const rebase = () => {
    if (!stage.current || !img) return;
    const rect = stage.current.getBoundingClientRect();
    gesture.current = { ids: [...pointers.current.keys()], points: [...pointers.current.values()], crop: { ...img } };
    // store the stage dimensions on the gesture snapshot (viewBox uses frame units)
    (gesture.current as Gesture & { width?: number; height?: number }).width = rect.width;
    (gesture.current as Gesture & { width?: number; height?: number }).height = rect.height;
  };
  const pointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    rebase();
  };
  const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !img || !frame || !stage.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const g = gesture.current;
    if (!g) return;
    const rect = stage.current.getBoundingClientRect();
    const points = g.ids.map((pointerId) => pointers.current.get(pointerId)).filter((p): p is Point => !!p);
    if (points.length === 0) return;
    const [baseA, baseB] = g.points;
    const [nowA, nowB] = points;
    let zoom = g.crop.zoom;
    let rotate = g.crop.rotate ?? 0;
    let centerDelta = { x: nowA.x - baseA.x, y: nowA.y - baseA.y };
    if (baseB && nowB) {
      const oldDistance = Math.max(1, distance(baseA, baseB));
      zoom = clamp(g.crop.zoom * distance(nowA, nowB) / oldDistance, 1, 5);
      const delta = wrapAngle(angle(nowA, nowB) - angle(baseA, baseB));
      rotate = ((g.crop.rotate ?? 0) + Math.round(delta / 90) * 90 + 360) % 360;
      const baseCenter = { x: (baseA.x + baseB.x) / 2, y: (baseA.y + baseB.y) / 2 };
      const nextCenter = { x: (nowA.x + nowB.x) / 2, y: (nowA.y + nowB.y) / 2 };
      centerDelta = { x: nextCenter.x - baseCenter.x, y: nextCenter.y - baseCenter.y };
    }
    const geometry = getGeometry({ ...g.crop, zoom, rotate: rotate as ImageValue["rotate"] });
    const dx = centerDelta.x * frame.width / rect.width;
    const dy = centerDelta.y * frame.height / rect.height;
    setCrop({ ...g.crop, zoom, rotate: rotate as ImageValue["rotate"], x: geometry.maxX ? clamp(g.crop.x - dx / geometry.maxX, -1, 1) : 0, y: geometry.maxY ? clamp(g.crop.y - dy / geometry.maxY, -1, 1) : 0 });
  };
  const pointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    rebase();
  };

  const clipId = `${id}-crop`;
  const sideways = !!img && (img.rotate === 90 || img.rotate === 270);
  const geom = img ? getGeometry(img) : { shownW: 0, shownH: 0, maxX: 0, maxY: 0 };
  const cx = frame ? frame.width / 2 - ((geom.shownW - frame.width) / 2) * (img?.x ?? 0) : 0;
  const cy = frame ? frame.height / 2 - ((geom.shownH - frame.height) / 2) * (img?.y ?? 0) : 0;
  const imageW = sideways ? geom.shownH : geom.shownW;
  const imageH = sideways ? geom.shownW : geom.shownH;

  return <div className="grid gap-3">
    <input ref={input} id={`${id}-file`} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
    {img ? <div className="grid gap-3 rounded-md bg-surface p-3">
      <div className="flex items-center gap-3">
        <img src={imageSrc} alt="" className="size-14 rounded object-cover" />
        <div className="flex flex-1 flex-wrap gap-1">
          <Button type="button" size="sm" onClick={openCrop}>Adjust crop</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => input.current?.click()} loading={busy}>Replace</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange("")} aria-label="Remove photo"><Trash2 /></Button>
        </div>
      </div>
      {dpi !== null && dpi < 150 && <p className="text-xs text-warning">This photo is about {dpi} DPI at this size and may look blurry when printed. Use a larger photo or zoom out.</p>}
    </div> : <button type="button" onClick={() => input.current?.click()} disabled={busy} className={cn("flex h-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed bg-surface text-sm text-muted-foreground transition-colors hover:border-ink/40 hover:text-foreground disabled:opacity-60", invalid && "border-destructive")}>
      <ImagePlus className="size-5" aria-hidden />{busy ? (target.ephemeral ? "Preparing photo..." : "Preparing and uploading...") : "Upload a photo (JPG, PNG, WebP, AVIF or HEIC, up to 30 MB)"}
    </button>}
    {!img && library.data && library.data.data.length > 0 && <div className="grid gap-2"><p className="text-xs text-muted-foreground">Or choose a recent upload</p><div className="flex flex-wrap gap-2">{library.data.data.slice(0, 8).map((u) => <button key={u.id} type="button" onClick={() => choose(u)} className="rounded outline-none focus-visible:ring-2 focus-visible:ring-ink/40"><img src={target.contentUrl(u.id, "thumb")} alt="Recent upload" className="size-12 rounded object-cover" /></button>)}</div></div>}
    {error && <p className="text-xs text-destructive">{error}</p>}

    <Dialog open={cropOpen} onOpenChange={(open) => { if (!open) closeCrop(false); }}>
      <DialogContent className="w-[min(560px,96vw)] max-w-none gap-0 overflow-hidden p-0 sm:max-w-none [&>button:last-child]:hidden">
        <div className="flex h-12 items-center justify-between border-b px-4">
          <button type="button" onClick={() => closeCrop(false)} aria-label="Cancel crop" className="rounded p-1 text-muted-foreground hover:bg-muted"><X className="size-5" /></button>
          <div className="text-center"><DialogTitle className="text-sm font-medium">Drag the image to adjust</DialogTitle><DialogDescription className="sr-only">Drag to reposition. Pinch with two fingers to zoom or rotate.</DialogDescription></div>
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="flex items-center gap-1 text-sm font-medium text-primary"><Upload className="size-4" />{busy ? "Uploading" : "Upload"}</button>
        </div>
        <div className="relative flex min-h-64 max-h-[65vh] items-center justify-center bg-neutral-500 p-3 sm:p-6">
          {frame && img && <div ref={stage} className="relative w-full select-none overflow-hidden" style={{ aspectRatio: `${frame.width}/${frame.height}`, maxHeight: "58vh", touchAction: "none" }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
            <svg className="absolute inset-0 size-full" viewBox={`0 0 ${frame.width} ${frame.height}`} preserveAspectRatio="xMidYMid meet" aria-label="Photo crop preview">
              <defs><clipPath id={clipId}>{frame.clip?.shape === "ellipse" ? <ellipse cx={frame.width / 2} cy={frame.height / 2} rx={frame.width / 2} ry={frame.height / 2} /> : frame.clip?.shape === "path" ? <path d={frame.clip.d} transform={`scale(${frame.width / frame.clip.viewWidth} ${frame.height / frame.clip.viewHeight})`} /> : <rect x="0" y="0" width={frame.width} height={frame.height} rx={frame.clip?.shape === "rect" ? frame.clip.radius : 0} />}</clipPath></defs>
              <g clipPath={`url(#${clipId})`}>
                <image href={imageSrc} x={-imageW / 2} y={-imageH / 2} width={imageW} height={imageH} preserveAspectRatio="none" transform={`translate(${cx} ${cy})${img.rotate ? ` rotate(${img.rotate})` : ""}${img.flipX ? " scale(-1 1)" : ""}`} />
              </g>
              <rect x="0.5" y="0.5" width={frame.width - 1} height={frame.height - 1} fill="none" stroke="white" strokeOpacity=".9" strokeWidth={Math.max(1, frame.width / 500)} pointerEvents="none" />
            </svg>
            <div className="absolute right-2 top-1/2 grid -translate-y-1/2 overflow-hidden rounded-full bg-white shadow-sm">
              <button type="button" aria-label="Zoom in" onClick={() => update({ zoom: clamp(img.zoom + 0.15, 1, 5) })} className="grid size-8 place-items-center text-foreground hover:bg-muted"><Plus className="size-4" /></button>
              <button type="button" aria-label="Zoom out" onClick={() => update({ zoom: clamp(img.zoom - 0.15, 1, 5) })} className="grid size-8 place-items-center text-foreground hover:bg-muted"><Minus className="size-4" /></button>
            </div>
          </div>}
          <button type="button" onClick={() => closeCrop(true)} aria-label="Apply crop" className="absolute bottom-3 right-3 grid size-12 place-items-center rounded-full bg-emerald-500 text-white shadow-sm hover:bg-emerald-600"><Check className="size-6" /></button>
        </div>
        <div className="flex items-center justify-between px-4 py-2 text-xs text-white/90 sm:hidden"><span>Drag to position</span><span>Pinch to zoom · twist to rotate</span><button type="button" onClick={() => img && update({ rotate: (((img.rotate ?? 0) + 90) % 360) as ImageValue["rotate"] })} className="rounded bg-white/15 p-1.5" aria-label="Rotate image"><RotateCw className="size-4" /></button></div>
      </DialogContent>
    </Dialog>
  </div>;
}
