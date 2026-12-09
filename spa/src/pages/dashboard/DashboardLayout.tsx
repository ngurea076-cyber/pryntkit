import { useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/lib/auth";
import { Skeleton } from "@pryntkit/ui/components/primitives";
import { DesignCardSkeletons } from "@/components/loading/skeletons";

export function DashboardLayout() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const pathname = useLocation().pathname;

  useEffect(() => {
    if (!loading && !user) navigate(`/sign-in?next=${encodeURIComponent(pathname)}`, { replace: true });
  }, [loading, user, navigate, pathname]);

  if (loading || !user) return <div className="mx-auto grid min-h-[60vh] max-w-[1360px] content-start gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-8 lg:px-8" aria-label="Loading dashboard" aria-busy="true"><aside className="hidden gap-4 lg:grid"><Skeleton className="size-10 rounded-full" /><Skeleton className="h-4 w-32" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></aside><div className="grid content-start gap-5"><Skeleton className="h-8 w-48" /><Skeleton className="h-12 w-full rounded-2xl" /><Skeleton className="h-36 w-full rounded-2xl" /><DesignCardSkeletons count={4} /></div></div>;

  const showEvents = user.accountType === "creator" || user.isStaff;
  const initials = user.name.trim().slice(0, 1).toUpperCase() || "P";

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-[#f8f9fc]">
      <div className="mx-auto grid max-w-[1360px] gap-5 px-4 pb-28 pt-5 sm:px-6 sm:pb-32 sm:pt-7 lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-8 lg:px-8 lg:py-8">
        <aside className="hidden lg:block">
          <div className="sticky top-28 grid content-start gap-6">
            <div className="flex min-w-0 items-center gap-3 px-2">
              <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-white">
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
    </div>
  );
}
