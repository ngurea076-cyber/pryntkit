import { useState } from "react";
import { ImagePlus, Trash2, Upload } from "lucide-react";
import { api } from "../../lib/api";
import { prepareImageUpload } from "../../lib/image-upload";
import { HERO_CATEGORIES, type HeroCategory, type HeroSetting } from "../../lib/settings";
import { Button, Card, Spinner } from "../../components/ui";
import { AdminHeading, errorText, useResource } from "./shared";

type HeroValue = HeroSetting & { categories: HeroCategory[] };

function normalizeHero(value: HeroSetting): HeroValue {
  return {
    logo: value.logo ?? null,
    left: value.left ?? null,
    center: value.center ?? null,
    right: value.right ?? null,
    categories: HERO_CATEGORIES.map((category) => ({
      ...category,
      image: value.categories?.find((saved) => saved.id === category.id)?.image ?? (category.id === "posters" ? value.center : null),
    })),
  };
}

export function AdminHero() {
  const { data, loading, reload } = useResource<{ value: HeroSetting; isDefault: boolean }>("/admin/settings/home.hero", {
    value: { left: null, center: null, right: null, categories: [] }, isDefault: true,
  });
  const [value, setValue] = useState<HeroValue | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const v = value ?? normalizeHero(data.value);

  function setImage(id: string, image: string | null) {
    if (id === "logo") {
      setValue({ ...v, logo: image });
      return;
    }
    setValue({ ...v, categories: v.categories.map((category) => category.id === id ? { ...category, image } : category) });
  }

  async function uploadImage(id: string, file: File) {
    setUploading(id);
    setError(null);
    setMsg(null);
    try {
      const optimized = await prepareImageUpload(file, { maxDimension: 2400, targetBytes: 1_500_000, maxUploadBytes: 10 * 1024 * 1024 });
      const signed = await api.get<{ enabled: boolean; id: string; cloudName: string; apiKey: string; timestamp: number; publicId: string; signature: string }>("/admin/banners/images/sign");
      if (!signed.enabled) throw new Error("Cloudinary is not configured.");
      const payload = new FormData();
      payload.append("file", optimized);
      payload.append("public_id", signed.publicId);
      payload.append("timestamp", String(signed.timestamp));
      payload.append("api_key", signed.apiKey);
      payload.append("signature", signed.signature);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/image/upload`, { method: "POST", body: payload });
      const uploaded = await response.json() as { public_id?: string; version?: number; signature?: string; width?: number; height?: number; bytes?: number; format?: string; error?: { message?: string } };
      if (!response.ok || !uploaded.public_id || !uploaded.version || !uploaded.signature || !uploaded.format) {
        throw new Error(uploaded.error?.message || "The hero image upload failed.");
      }
      const saved = await api.post<{ url: string }>("/admin/banners/images/register", {
        id: signed.id, public_id: uploaded.public_id, version: uploaded.version, signature: uploaded.signature,
        width: uploaded.width, height: uploaded.height, bytes: uploaded.bytes, format: uploaded.format,
      });
      setImage(id, saved.url);
      setMsg("Image uploaded. Save changes to publish it on the homepage.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setUploading(null);
    }
  }

  async function save() {
    setMsg(null);
    setError(null);
    try {
      await api.put("/admin/settings/home.hero", { value: v });
      setMsg("Homepage images and logo saved.");
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Homepage hero" description="Upload a showcase image for each design category. They appear as switchable previews on the homepage." />
      <Card className="mb-4 overflow-hidden">
        <div className="grid gap-4 p-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <div className="flex h-24 items-center justify-center rounded-md bg-slate-50 p-3">
            {v.logo ? <img src={v.logo} alt="Main logo preview" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted-foreground">Using default logo</span>}
          </div>
          <div className="grid gap-2">
            <h2 className="text-sm font-semibold">Main logo</h2>
            <p className="text-xs text-muted-foreground">Upload the logo used in the website header. Recommended: 600 × 200 px (3:1), with a transparent background. Use PNG or WebP.</p>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-3 py-2 text-xs font-medium text-white hover:bg-primary-hover">
                <Upload className="size-3.5" /> {uploading === "logo" ? "Uploading…" : v.logo ? "Replace logo" : "Upload logo"}
                <input type="file" accept="image/png,image/webp,image/jpeg,image/avif" className="sr-only" disabled={uploading !== null} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage("logo", file); event.target.value = ""; }} />
              </label>
              {v.logo && <button type="button" onClick={() => setImage("logo", null)} aria-label="Remove main logo" className="grid size-9 place-items-center rounded-full border border-border text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" /></button>}
            </div>
          </div>
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {v.categories.map((category) => (
          <Card key={category.id} className="overflow-hidden">
            <div className="flex aspect-[4/3] items-center justify-center bg-sky-50">
              {category.image ? (
                <img src={category.image} alt={`${category.label} preview`} className="h-full w-full object-contain p-2" />
              ) : (
                <div className="grid justify-items-center gap-2 text-sky-700/60"><ImagePlus className="size-8" /><span className="text-xs">No image yet</span></div>
              )}
            </div>
            <div className="grid gap-3 p-3">
              <div>
                <h2 className="text-sm font-semibold">{category.label}</h2>
                <p className="mt-1 text-xs text-muted-foreground">Recommended: 1200 × 900 px (4:3).</p>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-3 py-2 text-xs font-medium text-white hover:bg-primary-hover">
                  <Upload className="size-3.5" /> {uploading === category.id ? "Uploading…" : category.image ? "Replace image" : "Upload image"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" disabled={uploading !== null} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(category.id, file); event.target.value = ""; }} />
                </label>
                {category.image && (
                  <button type="button" onClick={() => setImage(category.id, null)} aria-label={`Remove ${category.label} image`} className="grid size-9 shrink-0 place-items-center rounded-full border border-border text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button onClick={save}>Save homepage images</Button>
        {msg && <span role="status" className="text-sm text-muted-foreground">{msg}</span>}
        {error && <span role="alert" className="text-sm text-destructive">{error}</span>}
      </div>
      <p className="mt-3 max-w-2xl text-xs leading-relaxed text-muted-foreground">Uploads are optimized before being stored in Cloudinary. After uploading or removing images, press Save homepage images to publish them on the homepage.</p>
    </div>
  );
}
