"use client";

import { Button } from "@pryntkit/ui/components/button";
import { ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { apiFetch } from "@/lib/api";

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Square (1:1) listing thumbnail. The server centre-crops anything that isn't square to 1200 × 1200,
 * so the preview here uses the same crop. Without one, listings show the rendered design.
 */
export function TemplateThumbnail({ templateId, thumbnailUrl, previewUrl }: { templateId: string; thumbnailUrl: string | null; previewUrl: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState(thumbnailUrl);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  async function upload(file: File) {
    setMessage(null);
    if (!ACCEPT.split(",").includes(file.type)) return setMessage({ kind: "error", text: "Use a JPG, PNG or WebP image." });
    if (file.size > MAX_BYTES) return setMessage({ kind: "error", text: "Images can be up to 10 MB." });
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch(`/api/v1/admin/templates/${templateId}/thumbnail`, { method: "POST", body, credentials: "same-origin" });
      const json = (await res.json().catch(() => null)) as { thumbnailUrl?: string; cropped?: boolean; message?: string } | null;
      if (!res.ok || !json?.thumbnailUrl) throw new Error(json?.message ?? `Upload failed (${res.status})`);
      setCurrent(json.thumbnailUrl);
      setMessage({ kind: "info", text: json.cropped ? "Saved. The image wasn't square, so it was centre-cropped to 1:1." : "Saved." });
      router.refresh();
    } catch (e) {
      setMessage({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await apiFetch(`/admin/templates/${templateId}/thumbnail`, { method: "DELETE" });
      setCurrent(null);
      setMessage({ kind: "info", text: "Removed. Listings show the design preview again." });
      router.refresh();
    } catch (e) {
      setMessage({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex gap-4">
      <div className="flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface">
        {/* eslint-disable-next-line @next/next/no-img-element -- served by the API */}
        <img src={current ?? previewUrl} alt="Listing thumbnail" className={current ? "size-full object-cover" : "max-h-full max-w-full object-contain p-2"} />
      </div>
      <div className="grid content-start gap-2">
        <p className="text-sm font-medium">Listing thumbnail (1:1)</p>
        <p className="text-xs text-muted-foreground">
          Shown on template cards. Square images work best (at least 300 × 300 px, ideally 1200 × 1200). Other sizes are centre-cropped.
          {!current && " Currently using the design preview."}
        </p>
        <div className="flex gap-2">
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            aria-label="Thumbnail image file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
          <Button type="button" size="sm" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
            <ImagePlus /> {current ? "Replace" : "Upload"} thumbnail
          </Button>
          {current && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void remove()}>
              Remove
            </Button>
          )}
        </div>
        {message && <p role={message.kind === "error" ? "alert" : "status"} className={message.kind === "error" ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{message.text}</p>}
      </div>
    </div>
  );
}
