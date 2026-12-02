import { useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/lib/auth";

export function DashboardLayout() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const pathname = useLocation().pathname;

  useEffect(() => {
    if (!loading && !user) navigate(`/sign-in?next=${encodeURIComponent(pathname)}`, { replace: true });
  }, [loading, user, navigate, pathname]);

  if (loading || !user) return <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">Loading…</div>;

  const showEvents = user.accountType === "creator" || user.isStaff;

  return (
    <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-10 sm:px-8 lg:grid-cols-[220px_1fr]">
      <aside className="grid content-start gap-6">
        <div className="hidden lg:block">
          <p className="text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
        <DashboardNav showEvents={showEvents} />
      </aside>
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
