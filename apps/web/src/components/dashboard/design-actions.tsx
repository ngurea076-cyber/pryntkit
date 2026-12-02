"use client";

import { Button } from "@pryntkit/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pryntkit/ui/components/dialog";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { apiFetch } from "@/lib/api";

export function DesignActions({
  id,
  title,
  folderId = null,
  folders = [],
}: {
  id: string;
  title: string;
  folderId?: string | null;
  folders?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      setError(null);
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      {folders.length > 0 && (
        <select
          aria-label={`Move ${title} to folder`}
          value={folderId ?? ""}
          disabled={pending}
          className="h-7 max-w-36 rounded bg-secondary px-2 text-xs"
          onChange={(e) =>
            run(() => apiFetch(`/designs/${id}/move`, { method: "POST", body: JSON.stringify({ folderId: e.target.value || null }) }))
          }
        >
          <option value="">No folder</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        disabled={pending}
        className="text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50"
        onClick={() => run(() => apiFetch(`/designs/${id}/duplicate`, { method: "POST" }))}
      >
        Duplicate
      </button>
      <Dialog>
        <DialogTrigger asChild>
          <button type="button" className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
            Delete
          </button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{title}”?</DialogTitle>
            <DialogDescription>This permanently deletes the design and its version history.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button variant="destructive" loading={pending} onClick={() => run(() => apiFetch(`/designs/${id}`, { method: "DELETE" }))}>
              Delete design
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {error && <span className="w-full text-destructive">{error}</span>}
    </div>
  );
}
