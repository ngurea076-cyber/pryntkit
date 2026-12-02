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
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { useState, useTransition } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "@/lib/api";

export function CollectionForm({
  mode = "create",
  collection,
  onCreated,
  onSaved,
}: {
  mode?: "create" | "edit";
  collection?: { id: string; name: string; description: string | null };
  onCreated?: () => void;
  onSaved?: () => void;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const body = JSON.stringify({ name: name.trim(), description: description.trim() || null });
        if (mode === "create") {
          const created = await apiFetch<{ id: string }>("/collections", { method: "POST", body });
          setOpen(false);
          setName("");
          setDescription("");
          onCreated?.();
          navigate(`/dashboard/collections/${created.id}`);
        } else {
          await apiFetch(`/collections/${collection!.id}`, { method: "PATCH", body });
          setOpen(false);
          onSaved?.();
        }
      } catch (err) {
        setError((err as Error).message);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={mode === "create" ? "default" : "secondary"}>{mode === "create" ? "New collection" : "Edit"}</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{mode === "create" ? "New collection" : "Edit collection"}</DialogTitle>
            <DialogDescription>Collections are private to you.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="collection-name">Name</Label>
            <Input id="collection-name" value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="collection-description">Description (optional)</Label>
            <Textarea id="collection-description" value={description} maxLength={280} onChange={(e) => setDescription(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" loading={pending} disabled={!name.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteCollection({ id, name }: { id: string; name: string }) {
  const navigate = useNavigate();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">Delete</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete “{name}”?</DialogTitle>
          <DialogDescription>The collection is removed. The templates themselves are not affected.</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button
            variant="destructive"
            loading={pending}
            onClick={() =>
              startTransition(async () => {
                try {
                  await apiFetch(`/collections/${id}`, { method: "DELETE" });
                  navigate("/dashboard/collections");
                } catch (e) {
                  setError((e as Error).message);
                }
              })
            }
          >
            Delete collection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveFromCollection({ collectionId, templateId, onRemoved }: { collectionId: string; templateId: string; onRemoved: () => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="justify-self-start text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50"
      onClick={() =>
        startTransition(async () => {
          await apiFetch(`/collections/${collectionId}/templates/${templateId}`, { method: "DELETE" }).catch(() => undefined);
          onRemoved();
        })
      }
    >
      {pending ? "Removing…" : "Remove from collection"}
    </button>
  );
}
