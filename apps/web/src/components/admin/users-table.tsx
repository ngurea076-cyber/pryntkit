"use client";

import { ROLE_LABELS, ROLE_NAMES, type RoleName } from "@pryntkit/auth/permissions";
import { Button } from "@pryntkit/ui/components/button";
import { Input } from "@pryntkit/ui/components/input";
import { Badge, Skeleton } from "@pryntkit/ui/components/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@pryntkit/ui/components/table";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { apiFetch } from "@/lib/api";
import { EditRolesDialog } from "./edit-roles-dialog";

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  banned: boolean;
  roles: RoleName[];
  createdAt: string;
}

interface UsersResponse {
  data: AdminUserRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

export function UsersTable({ currentUserId, canAssignRoles }: { currentUserId: string; canAssignRoles: boolean }) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<RoleName | "">("");
  const [page, setPage] = useState(1);
  const deferredSearch = useDeferredValue(search.trim());

  const params = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (deferredSearch) params.set("search", deferredSearch);
  if (role) params.set("role", role);

  const query = useQuery({
    queryKey: ["admin-users", deferredSearch, role, page],
    queryFn: () => apiFetch<UsersResponse>(`/admin/users?${params.toString()}`),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            aria-label="Search users"
            placeholder="Search by name or email"
            className="pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          aria-label="Filter by role"
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={role}
          onChange={(e) => {
            setRole(e.target.value as RoleName | "");
            setPage(1);
          }}
        >
          <option value="">All roles</option>
          {ROLE_NAMES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Joined</TableHead>
              {canAssignRoles && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.isPending &&
              Array.from({ length: 5 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={canAssignRoles ? 5 : 4}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {query.isError && (
              <TableRow>
                <TableCell colSpan={canAssignRoles ? 5 : 4} className="text-destructive">
                  {query.error.message}
                </TableCell>
              </TableRow>
            )}
            {query.data?.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={canAssignRoles ? 5 : 4} className="py-10 text-center text-muted-foreground">
                  No users match your filters.
                </TableCell>
              </TableRow>
            )}
            {query.data?.data.map((user) => (
              <TableRow key={user.id}>
                <TableCell>
                  <div className="font-medium">{user.name}</div>
                  <div className="text-muted-foreground">{user.email}</div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {user.roles.map((r) => (
                      <Badge key={r} variant={r === "customer" ? "secondary" : "default"}>
                        {ROLE_LABELS[r]}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell>
                  {user.banned ? (
                    <Badge variant="destructive">Banned</Badge>
                  ) : user.emailVerified ? (
                    <Badge variant="success">Verified</Badge>
                  ) : (
                    <Badge variant="outline">Unverified</Badge>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">{dateFormat.format(new Date(user.createdAt))}</TableCell>
                {canAssignRoles && (
                  <TableCell className="text-right">
                    <EditRolesDialog user={user} isSelf={user.id === currentUserId} />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {query.data && query.data.pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {query.data.pagination.page} of {query.data.pagination.totalPages} ·{" "}
            {query.data.pagination.total.toLocaleString("en-KE")} users
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft /> Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= query.data.pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
