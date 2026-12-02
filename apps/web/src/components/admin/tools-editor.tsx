"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { ToolsSetting } from "@/lib/settings";
import { SaveBar, slugify, useSetting } from "./content-shared";

const ICONS = ["eraser", "sparkles", "image", "wand", "scissors", "palette", "qr", "type", "crop", "layers"] as const;
type Tool = ToolsSetting["tools"][number];
const selectClass = "h-10 w-full rounded-full border bg-white px-3 text-sm";

/** Admin → Tools: the header's Tools menu (live link or "Coming soon"). */
export function ToolsEditor({ initial, canEdit }: { initial: ToolsSetting; canEdit: boolean }) {
  const { value, setValue, status, save, reset } = useSetting<ToolsSetting>("nav.tools", initial);
  const setTool = (i: number, patch: Partial<Tool>) => setValue((v) => ({ tools: v.tools.map((t, j) => (j === i ? { ...t, ...patch } : t)) }));
  const move = (i: number, d: -1 | 1) =>
    setValue((v) => {
      const tools = [...v.tools];
      const [x] = tools.splice(i, 1);
      tools.splice(i + d, 0, x!);
      return { tools };
    });

  return (
    <fieldset disabled={!canEdit} className="grid gap-4">
      {value.tools.length === 0 && <p className="rounded-2xl bg-surface p-6 text-center text-sm text-muted-foreground">No tools. The Tools menu is hidden from the header.</p>}
      {value.tools.map((t, i) => (
        <div key={i} className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-[1fr_1fr_160px_auto] sm:items-end">
          <label className="grid gap-1.5 text-sm font-medium">
            Name
            <Input value={t.label} maxLength={40} onChange={(e) => setTool(i, { label: e.target.value, id: slugify(e.target.value) || t.id })} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Description
            <Input value={t.description} maxLength={120} onChange={(e) => setTool(i, { description: e.target.value })} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Icon
            <select className={selectClass} value={t.icon} onChange={(e) => setTool(i, { icon: e.target.value as Tool["icon"] })}>
              {ICONS.map((ic) => (
                <option key={ic} value={ic}>
                  {ic}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-1">
            <Button type="button" size="icon" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp />
            </Button>
            <Button type="button" size="icon" variant="ghost" aria-label="Move down" disabled={i === value.tools.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown />
            </Button>
            <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${t.label}`} onClick={() => setValue((v) => ({ tools: v.tools.filter((_, j) => j !== i) }))}>
              <Trash2 />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-4">
            <label className="flex items-center gap-2">
              <input type="radio" checked={t.href === null} onChange={() => setTool(i, { href: null })} /> Coming soon
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" checked={t.href !== null} onChange={() => setTool(i, { href: t.href ?? "/" })} /> Live at
            </label>
            {t.href !== null && <Input className="max-w-sm" value={t.href} placeholder="/tools/knockout or https://…" onChange={(e) => setTool(i, { href: e.target.value })} />}
          </div>
        </div>
      ))}
      {value.tools.length < 12 && (
        <Button type="button" variant="secondary" className="w-fit" onClick={() => setValue((v) => ({ tools: [...v.tools, { id: `tool-${v.tools.length + 1}`, label: "", description: "", icon: "sparkles", href: null }] }))}>
          <Plus /> Add tool
        </Button>
      )}
      <SaveBar status={status} onSave={save} onReset={reset} canEdit={canEdit} />
    </fieldset>
  );
}
