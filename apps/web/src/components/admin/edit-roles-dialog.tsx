"use client";

import { ROLE_LABELS, STAFF_ROLES, type RoleName } from "@pryntkit/auth/permissions";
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
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import type { AdminUserRow } from "./users-table";

export function EditRolesDialog({ user, isSelf }: { user: AdminUserRow; isSelf: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<RoleName>>(new Set(user.roles.filter((r) => r !== "customer")));

  const mutation = useMutation({
    mutationFn: (roles: RoleName[]) =>
      apiFetch<{ id: string; roles: RoleName[] }>(`/admin/users/${user.id}/roles`, {
        method: "PATCH",
        body: JSON.stringify({ roles: roles.length ? roles : ["customer"] }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      setOpen(false);
    },
  });

  function toggle(role: RoleName, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(role);
      else next.delete(role);
      return next;
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setSelected(new Set(user.roles.filter((r) => r !== "customer")));
          mutation.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Edit roles
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Roles for {user.name}</DialogTitle>
          <DialogDescription>
            Users without a staff role are customers. Changes take effect on their next request and are recorded in the
            audit log.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {STAFF_ROLES.map((role) => {
            const lockSelf = isSelf && role === "super_admin";
            return (
              <Label key={role} className="font-normal">
                <Checkbox
                  checked={selected.has(role)}
                  disabled={lockSelf}
                  onCheckedChange={(v) => toggle(role, v === true)}
                />
                {ROLE_LABELS[role]}
                {lockSelf && <span className="text-xs text-muted-foreground">(you can&apos;t remove your own)</span>}
              </Label>
            );
          })}
        </div>
        {mutation.isError && <p className="text-sm text-destructive">{mutation.error.message}</p>}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button loading={mutation.isPending} onClick={() => mutation.mutate([...selected])}>
            Save roles
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
