import type { ReactNode } from "react";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { DashboardWorkTabs } from "@/components/dashboard/dashboard-work-tabs";
import { requireSession } from "@/lib/session";
import { isStaff } from "@pryntkit/auth/permissions";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireSession("/dashboard");
  return (
    <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-10 sm:px-8 lg:grid-cols-[220px_1fr]">
      <aside className="grid content-start gap-6">
        <div className="hidden lg:block">
          <p className="text-sm font-medium">{session.user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{session.user.email}</p>
        </div>
        <DashboardNav showEvents={session.user.accountType === "creator" || isStaff(session.user.role)} />
      </aside>
      <div className="grid min-w-0 content-start gap-6">
        <DashboardWorkTabs />
        {children}
      </div>
    </div>
  );
}
