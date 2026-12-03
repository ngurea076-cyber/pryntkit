import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeading } from "@/components/dashboard/empty-state";
import { dashboardNavGroups } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/lib/auth";

export function DashboardMore() {
  const { user } = useAuth();
  const showEvents = user?.accountType === "creator" || !!user?.isStaff;
  const groups = dashboardNavGroups.filter((group) => !group.creatorOnly || showEvents);

  return (
    <div className="grid gap-8">
      <PageHeading title="More" description="All the pages in your PryntKit workspace." />
      <div className="grid gap-7">
        {groups.map((group) => (
          <section key={group.label} className="grid gap-3">
            <h2 className="text-sm font-semibold text-muted-foreground">{group.label}</h2>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {group.items.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link to={href} className="group flex min-h-16 items-center gap-3 rounded-2xl border border-[#e8eaf2] bg-white px-4 py-3 transition-colors hover:border-primary/25 hover:bg-white hover:shadow-card">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
                      <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
