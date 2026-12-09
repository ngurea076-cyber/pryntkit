import { useRef, useState } from "react";
import { api } from "../../lib/api";
import { prepareImageUpload } from "../../lib/image-upload";
import { Button, Card, Input, Spinner } from "../../components/ui";
import { AdminHeading, errorText, Field, Modal, useResource } from "./shared";

type Audience = "ALL_USERS" | "NEW_USERS" | "EXISTING_USERS" | "NO_PURCHASES" | "HAS_PURCHASED";
type ActionType = "BUTTON" | "COPY_CODE" | "NONE";
interface Banner {
  id: string;
  placement: string;
  title: string;
  body: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  backgroundColor: string;
  textColor: string;
  imageUrl: string | null;
  actionType: ActionType;
  couponCode: string | null;
  audience: Audience;
  audienceDays: number;
  isActive: boolean;
  sortOrder: number;
  impressions?: number;
  clicks?: number;
  conversionRate?: number;
}

const PLACEMENTS = ["DASHBOARD", "ANNOUNCEMENT_BAR", "HOME_PROMO", "TEMPLATES_TOP"];
const AUDIENCES: { value: Audience; label: string }[] = [
  { value: "ALL_USERS", label: "All signed-in users" },
  { value: "NEW_USERS", label: "New accounts" },
  { value: "EXISTING_USERS", label: "Existing accounts" },
  { value: "NO_PURCHASES", label: "Users with no purchases" },
  { value: "HAS_PURCHASED", label: "Users who have purchased" },
];
const ACTIONS: { value: ActionType; label: string }[] = [
  { value: "BUTTON", label: "Button" },
  { value: "COPY_CODE", label: "Copy coupon code" },
  { value: "NONE", label: "No action" },
];
const selectClass = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";

export function AdminBanners() {
  const { data, loading, reload } = useResource<Banner[]>("/admin/banners", []);
  const [editing, setEditing] = useState<Partial<Banner> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const isDashboard = editing?.placement === "DASHBOARD";
  const imageDimensionHint = editing?.placement === "HOME_PROMO"
    ? "Recommended: 1600 × 900 px (16:9). This banner appears on the homepage."
    : editing?.placement === "DASHBOARD"
      ? "Recommended: 1600 × 600 px (8:3 landscape). The banner crops to fill the dashboard area."
      : "This placement displays text only; use HOME_PROMO for a homepage image banner or DASHBOARD for a dashboard image banner.";

  function newBanner() {
    setError(null);
    setEditing({ placement: "DASHBOARD", title: "", body: "", imageUrl: "", actionType: "BUTTON", audience: "ALL_USERS", audienceDays: 14, isActive: true, sortOrder: 0, backgroundColor: "#04abef", textColor: "#071d2b" });
  }

  async function save() {
    if (!editing) return;
    setError(null);
    if (["HOME_PROMO", "DASHBOARD"].includes(editing.placement ?? "") && !editing.imageUrl) {
      setError("Upload a banner image before saving a homepage or dashboard banner.");
      return;
    }
    const body = {
      placement: editing.placement,
      title: editing.title,
      body: editing.body || null,
      image_url: editing.imageUrl || null,
      action_type: editing.actionType ?? "BUTTON",
      coupon_code: editing.couponCode || null,
      audience: editing.audience ?? "ALL_USERS",
      audience_days: editing.audienceDays ?? 14,
      cta_label: editing.ctaLabel || null,
      cta_href: editing.ctaHref || null,
      background_color: editing.backgroundColor ?? "#04abef",
      text_color: editing.textColor ?? "#071d2b",
      is_active: editing.isActive ?? true,
      sort_order: editing.sortOrder ?? 0,
    };
    try {
      if (editing.id) await api.patch(`/admin/banners/${editing.id}`, body);
      else await api.post("/admin/banners", body);
      setEditing(null);
      reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function uploadBannerImage(file: File) {
    setImageUploading(true);
    setError(null);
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
      if (!response.ok || !uploaded.public_id || !uploaded.version || !uploaded.signature || !uploaded.format) throw new Error(uploaded.error?.message || "The banner image upload failed.");
      const saved = await api.post<{ url: string }>("/admin/banners/images/register", { id: signed.id, public_id: uploaded.public_id, version: uploaded.version, signature: uploaded.signature, width: uploaded.width, height: uploaded.height, bytes: uploaded.bytes, format: uploaded.format });
      setEditing((current) => current ? { ...current, imageUrl: saved.url } : current);
    } catch (uploadError) {
      setError(errorText(uploadError));
    } finally {
      setImageUploading(false);
    }
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <AdminHeading title="Banners" action={<Button onClick={newBanner}>New banner</Button>} />
      <Card className="divide-y divide-border">
        {data.map((b) => (
          <div key={b.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
            <div className="flex min-w-0 items-center gap-3">
              {b.imageUrl && <img src={b.imageUrl} alt="" className="size-14 shrink-0 rounded-lg object-cover" />}
              <div className="min-w-0"><p className="truncate font-medium">{b.title}</p><p className="text-xs text-muted-foreground">{b.placement} · {b.placement === "DASHBOARD" ? (AUDIENCES.find((a) => a.value === b.audience)?.label ?? b.audience) : ""} · {b.isActive ? "active" : "hidden"}</p><p className="text-xs text-muted-foreground">{(b.impressions ?? 0).toLocaleString()} views · {(b.clicks ?? 0).toLocaleString()} clicks · {(b.conversionRate ?? 0).toFixed(1)}% conversion</p></div>
            </div>
            <div className="flex shrink-0 gap-2">
              <button onClick={() => { setError(null); setEditing({ ...b }); }} className="rounded-full bg-secondary px-3 py-1 text-xs">Edit</button>
              <button onClick={async () => { if (confirm("Delete banner?")) { await api.del(`/admin/banners/${b.id}`); reload(); } }} className="rounded-full bg-secondary px-3 py-1 text-xs hover:bg-destructive/10 hover:text-destructive">Delete</button>
            </div>
          </div>
        ))}
        {data.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No banners.</p>}
      </Card>

      {editing && (
        <Modal title={editing.id ? "Edit banner" : "New banner"} onClose={() => setEditing(null)}>
          <div className="grid max-h-[75vh] gap-3 overflow-y-auto pr-1">
            <Field label="Placement">
              <select value={editing.placement ?? "DASHBOARD"} onChange={(e) => setEditing({ ...editing, placement: e.target.value })} className={selectClass}>
                {PLACEMENTS.map((p) => <option key={p} value={p}>{p.replaceAll("_", " ")}</option>)}
              </select>
            </Field>
            <Field label="Title"><Input value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
            <Field label="Description"><Input value={editing.body ?? ""} onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></Field>
            <Field label={isDashboard || editing.placement === "HOME_PROMO" ? "Banner image (required)" : "Image (optional)"}>
              <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadBannerImage(file); event.target.value = ""; }} />
              <Button type="button" variant="outline" disabled={imageUploading} onClick={() => imageInput.current?.click()}>{imageUploading ? "Uploading image…" : editing.imageUrl ? "Replace image from device" : "Choose image from device"}</Button>
              {editing.imageUrl && <Button type="button" variant="ghost" onClick={() => setEditing({ ...editing, imageUrl: "" })}>Remove image</Button>}
              {editing.imageUrl && <img src={editing.imageUrl} alt="Banner preview" className="mt-2 max-h-40 w-full rounded-xl object-cover" />}
              <p className="mt-1 text-xs text-muted-foreground">{imageDimensionHint} Keep key text near the centre to stay visible on mobile crops.</p>
            </Field>

            {isDashboard ? <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Show to">
                  <select value={editing.audience ?? "ALL_USERS"} onChange={(e) => setEditing({ ...editing, audience: e.target.value as Audience })} className={selectClass}>
                    {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                  </select>
                </Field>
                <Field label="New account period (days)"><Input type="number" min={1} max={365} value={editing.audienceDays ?? 14} onChange={(e) => setEditing({ ...editing, audienceDays: Number(e.target.value) })} /></Field>
              </div>
              <Field label="Banner action">
                <select value={editing.actionType ?? "BUTTON"} onChange={(e) => setEditing({ ...editing, actionType: e.target.value as ActionType })} className={selectClass}>
                  {ACTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                </select>
              </Field>
              {editing.actionType === "COPY_CODE" ? <div className="grid grid-cols-2 gap-3">
                <Field label="Coupon code"><Input value={editing.couponCode ?? ""} onChange={(e) => setEditing({ ...editing, couponCode: e.target.value })} /></Field>
                <Field label="Button label (optional)"><Input placeholder="Copy code" value={editing.ctaLabel ?? ""} onChange={(e) => setEditing({ ...editing, ctaLabel: e.target.value })} /></Field>
              </div> : editing.actionType === "BUTTON" ? <div className="grid grid-cols-2 gap-3">
                <Field label="Button label"><Input value={editing.ctaLabel ?? ""} onChange={(e) => setEditing({ ...editing, ctaLabel: e.target.value })} /></Field>
                <Field label="Button link"><Input placeholder="/templates" value={editing.ctaHref ?? ""} onChange={(e) => setEditing({ ...editing, ctaHref: e.target.value })} /></Field>
              </div> : null}
              <p className="text-xs text-muted-foreground">Up to 3 active dashboard banners can be shown. They rotate automatically.</p>
            </> : <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Button label"><Input value={editing.ctaLabel ?? ""} onChange={(e) => setEditing({ ...editing, ctaLabel: e.target.value })} /></Field>
                <Field label="Button link"><Input value={editing.ctaHref ?? ""} onChange={(e) => setEditing({ ...editing, ctaHref: e.target.value })} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Background"><Input type="color" value={editing.backgroundColor ?? "#04abef"} onChange={(e) => setEditing({ ...editing, backgroundColor: e.target.value })} /></Field>
                <Field label="Text colour"><Input type="color" value={editing.textColor ?? "#071d2b"} onChange={(e) => setEditing({ ...editing, textColor: e.target.value })} /></Field>
              </div>
            </>}

            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.isActive ?? true} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} /> Active</label>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button disabled={imageUploading} onClick={save}>Save</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
