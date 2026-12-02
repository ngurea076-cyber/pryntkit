"use client";

import type { HeroSetting } from "@/lib/settings";
import { ImageUpload, SaveBar, useSetting } from "./content-shared";

/** Admin → Homepage: the three hero preview card images. */
export function HeroEditor({ initial, canEdit }: { initial: HeroSetting; canEdit: boolean }) {
  const { value, setValue, status, save, reset } = useSetting<HeroSetting>("home.hero", initial);
  return (
    <fieldset disabled={!canEdit} className="grid gap-6">
      <div className="grid gap-6 rounded-2xl border bg-white p-5 md:grid-cols-3">
        <ImageUpload label="Left card (Business Cards, front)" aspect="aspect-[85/55]" value={value.left} onChange={(left) => setValue((v) => ({ ...v, left }))} />
        <ImageUpload label="Centre card (Featured Design)" value={value.center} onChange={(center) => setValue((v) => ({ ...v, center }))} />
        <ImageUpload label="Right card (Instant Download)" aspect="aspect-[16/7]" value={value.right} onChange={(right) => setValue((v) => ({ ...v, right }))} />
      </div>
      <p className="text-xs text-muted-foreground">Tip: use landscape images for the right card and a business-card shaped image (85 × 55) for the left.</p>
      <SaveBar status={status} onSave={save} onReset={reset} canEdit={canEdit} />
    </fieldset>
  );
}
