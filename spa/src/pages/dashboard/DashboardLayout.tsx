import { useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { DashboardNav, MobileDashboardNav } from "@/components/dashboard/dashboard-nav";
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
  const initials = user.name.trim().slice(0, 1).toUpperCase() || "P";

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-[#f7f8fc]">
      <div className="mx-auto grid max-w-[1440px] gap-5 px-4 pb-28 pt-5 sm:px-6 sm:pb-32 sm:pt-7 lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-9 lg:px-8 lg:py-9">
        <aside className="hidden lg:block">
          <div className="sticky top-28 grid content-start gap-7">
            <div className="flex min-w-0 items-center gap-3 px-2">
              <div className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-white">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{user.name}</p>
                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              </div>
            </div>
            <DashboardNav showEvents={showEvents} />
          </div>
        </aside>
        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
      <MobileDashboardNav showEvents={showEvents} />
    </div>
  );
}
