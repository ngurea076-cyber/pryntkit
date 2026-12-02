"use client";

import { Button } from "@pryntkit/ui/components/button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorText, SelectInput, send, TextInput, useAction } from "./ui";

/** Sizes that make sense for event posters, shown first. */
const POSTER_FIRST = ["INSTAGRAM_POST", "INSTAGRAM_STORY", "FACEBOOK_POST", "A4", "A3", "A2", "ROLLUP"];

export function NewPosterTemplateForm({ sizes }: { sizes: { key: string; label: string; width: number; height: number; unit: string }[] }) {
  const router = useRouter();
  const a = useAction();
  const [title, setTitle] = useState("");
  const [size, setSize] = useState("INSTAGRAM_POST");
  const ordered = [...sizes].sort((x, y) => (POSTER_FIRST.indexOf(x.key) + 1 || 99) - (POSTER_FIRST.indexOf(y.key) + 1 || 99));
  return (
    <form
      className="grid gap-4 rounded-md bg-surface p-5 sm:grid-cols-[1fr_260px_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await a.run(() => send<{ id: string }>("/organizer/my-templates", "POST", { title, size, pages: 1 }), { refresh: false });
        if (r) router.push(`/design-studio/${r.id}`);
      }}
    >
      <TextInput label="Template name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Summit 2027 — I Will Be Attending" required minLength={3} maxLength={120} />
      <SelectInput
        label="Size"
        value={size}
        onChange={(e) => setSize(e.target.value)}
        options={ordered.map((s) => ({ value: s.key, label: `${s.label}${s.key.endsWith("LANDSCAPE") ? " landscape" : ""} · ${s.width} × ${s.height} ${s.unit}` }))}
      />
      <Button type="submit" loading={a.busy}>
        Create & open builder
      </Button>
      <div className="sm:col-span-3">
        <ErrorText error={a.error} />
      </div>
    </form>
  );
}

export function ArchiveTemplateButton({ id, title }: { id: string; title: string }) {
  const a = useAction();
  return (
    <>
      <button
        type="button"
        className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
        disabled={a.busy}
        onClick={() => {
          if (confirm(`Archive “${title}”? It disappears from this list and from new campaigns. Posters already made are kept.`)) {
            void a.run(() => send(`/organizer/my-templates/${id}/archive`, "POST"));
          }
        }}
      >
        Archive
      </button>
      <ErrorText error={a.error} />
    </>
  );
}
