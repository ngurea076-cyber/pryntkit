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
import { Input } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { FolderPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { apiFetch } from "@/lib/api";

function NameDialog({
  trigger,
  title,
  initial = "",
  onSave,
}: {
  trigger: React.ReactNode;
  title: string;
  initial?: string;
  onSave: (name: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setName(initial); setError(null); } }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              try {
                await onSave(name.trim());
                setOpen(false);
              } catch (err) {
                setError((err as Error).message);
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="folder-name">Folder name</Label>
            <Input id="folder-name" value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" loading={pending} disabled={!name.trim()}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewFolderButton() {
  const router = useRouter();
  return (
    <NameDialog
      title="New folder"
      trigger={
        <button type="button" className="flex items-center gap-2 rounded-md px-3 py-2 text-sm whitespace-nowrap text-muted-foreground hover:bg-secondary hover:text-foreground">
          <FolderPlus className="size-4" aria-hidden /> New folder
        </button>
      }
      onSave={async (name) => {
        const f = await apiFetch<{ id: string }>("/design-folders", { method: "POST", body: JSON.stringify({ name }) });
        router.push(`/dashboard/designs?folder=${f.id}` as never);
        router.refresh();
      }}
    />
  );
}

export function FolderActions({ folder }: { folder: { id: string; name: string; designCount: number } }) {
  const router = useRouter();
  const [alsoDesigns, setAlsoDesigns] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex gap-2">
      <NameDialog
        title="Rename folder"
        initial={folder.name}
        trigger={<Button variant="secondary">Rename</Button>}
        onSave={async (name) => {
          await apiFetch(`/design-folders/${folder.id}`, { method: "PATCH", body: JSON.stringify({ name }) });
          router.refresh();
        }}
      />
      <Dialog onOpenChange={(o) => { if (o) { setAlsoDesigns(false); setConfirm(""); setError(null); } }}>
        <DialogTrigger asChild>
          <Button variant="secondary">Delete</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{folder.name}”?</DialogTitle>
            <DialogDescription>
              The {folder.designCount} {folder.designCount === 1 ? "design" : "designs"} inside will be kept and moved out of the folder.
            </DialogDescription>
          </DialogHeader>
          {folder.designCount > 0 && (
            <div className="grid gap-3">
              <Label className="font-normal">
                <Checkbox checked={alsoDesigns} onCheckedChange={(v) => setAlsoDesigns(v === true)} />
                Also permanently delete the designs inside
              </Label>
              {alsoDesigns && (
                <div className="grid gap-2">
                  <Label htmlFor="confirm-folder">Type “{folder.name}” to confirm</Label>
                  <Input id="confirm-folder" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </div>
              )}
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button
              variant="destructive"
              loading={pending}
              disabled={alsoDesigns && confirm !== folder.name}
              onClick={() =>
                startTransition(async () => {
                  try {
                    const qs = alsoDesigns ? `?deleteDesigns=1&confirm=${encodeURIComponent(confirm)}` : "";
                    await apiFetch(`/design-folders/${folder.id}${qs}`, { method: "DELETE" });
                    router.push("/dashboard/designs");
                    router.refresh();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                })
              }
            >
              {alsoDesigns ? "Delete folder and designs" : "Delete folder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
