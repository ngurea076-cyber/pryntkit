import { Button } from "@pryntkit/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pryntkit/ui/components/dialog";
import { Input } from "@pryntkit/ui/components/input";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderPlus } from "lucide-react";
import { useState } from "react";
import { apiFetch } from "@/lib/api";

interface CollectionSummary {
  id: string;
  name: string;
  itemCount: number;
}

export function SaveToCollection({ templateId, label = "Collection", className }: { templateId: string; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const qc = useQueryClient();

  const collections = useQuery({
    queryKey: ["collections"],
    queryFn: () => apiFetch<{ data: CollectionSummary[] }>("/collections"),
    enabled: open,
  });
  const containing = useQuery({
    queryKey: ["collections-containing", templateId],
    queryFn: () => apiFetch<{ data: string[] }>(`/me/collections/containing/${templateId}`),
    enabled: open,
  });
  const inSet = new Set(containing.data?.data ?? []);

  const toggle = useMutation({
    mutationFn: ({ id, add }: { id: string; add: boolean }) =>
      apiFetch(`/collections/${id}/templates/${templateId}`, { method: add ? "POST" : "DELETE" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["collections-containing", templateId] }),
  });

  const create = useMutation({
    mutationFn: async (name: string) => {
      const created = await apiFetch<{ id: string }>("/collections", { method: "POST", body: JSON.stringify({ name }) });
      await apiFetch(`/collections/${created.id}/templates/${templateId}`, { method: "POST" });
    },
    onSuccess: async () => {
      setNewName("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["collections"] }),
        qc.invalidateQueries({ queryKey: ["collections-containing", templateId] }),
      ]);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" className={className}>
          <FolderPlus /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save to collection</DialogTitle>
          <DialogDescription>Group templates for an event, client or project.</DialogDescription>
        </DialogHeader>

        <div className="grid max-h-64 gap-3 overflow-y-auto">
          {collections.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
          {collections.data?.data.length === 0 && (
            <p className="text-sm text-muted-foreground">You don&apos;t have any collections yet.</p>
          )}
          {collections.data?.data.map((c) => (
            <Label key={c.id} className="font-normal">
              <Checkbox
                checked={inSet.has(c.id)}
                disabled={toggle.isPending || containing.isPending}
                onCheckedChange={(v) => toggle.mutate({ id: c.id, add: v === true })}
              />
              {c.name}
            </Label>
          ))}
        </div>

        <form
          className="flex gap-2 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) create.mutate(newName.trim());
          }}
        >
          <Input
            aria-label="New collection name"
            placeholder="New collection, e.g. Wedding designs"
            value={newName}
            maxLength={60}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Button type="submit" loading={create.isPending} disabled={!newName.trim()}>
            Create
          </Button>
        </form>
        {(create.error ?? toggle.error) && (
          <p className="text-sm text-destructive">{(create.error ?? toggle.error)?.message}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
