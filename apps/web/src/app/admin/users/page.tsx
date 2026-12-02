import { hasPermission } from "@pryntkit/auth/permissions";
import type { Metadata } from "next";
import { UsersTable } from "@/components/admin/users-table";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Users & roles" };

export default async function AdminUsersPage() {
  const session = await requireStaff("/admin/users", { customer: ["read"] });
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-[28px] font-medium">Users &amp; roles</h1>
        <p className="text-muted-foreground">Search accounts and manage staff access.</p>
      </div>
      <UsersTable
        currentUserId={session.user.id}
        canAssignRoles={hasPermission(session.user.role, { role: ["assign"] })}
      />
    </div>
  );
}
