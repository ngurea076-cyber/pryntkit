import { ArrowRight, Plug, Settings2, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeading } from "@/components/dashboard/empty-state";
import { dashboardNavGroups } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/lib/auth";

export function DashboardMore() {
  const { user } = useAuth();
  const showEvents = user?.accountType === "creator" || !!user?.isStaff;
  const groups = dashboardNavGroups
    .filter((group) => !group.creatorOnly || showEvents)
    .map((group) => {
      if (group.label === "Your work") {
        return { ...group, items: group.items.filter((item) => item.href !== "/dashboard/designs") };
      }
      if (group.label === "Creator tools") {
        return {
          ...group,
          label: "Campaigns",
          items: group.items
            .filter((item) => item.href !== "/dashboard/integrations")
            .map((item) => item.href === "/dashboard/poster-templates" ? { ...item, label: "Templates" } : item),
        };
      }
      if (group.label === "Account") {
        return {
          ...group,
          label: "Settings",
          items: [
            ...group.items.map((item) => ({ ...item, label: "Account" })),
            { href: "/dashboard/integrations", label: "API Integrations", icon: Plug },
          ],
        };
      }
      return group;
    })
    .filter((group) => group.items.length > 0);

  return (
    <div className="grid gap-8">
      <PageHeading title="More" description="Your account and everything in your PryntKit workspace." />
      <section className="flex flex-col gap-4 rounded-3xl border border-[#e8eaf2] bg-white p-5 sm:flex-row sm:items-center sm:p-6">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-primary">
          {user?.image ? <img src={user.image} alt="" className="size-full object-cover" /> : user?.name ? <span className="text-xl font-semibold">{user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</span> : <UserRound className="size-7" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{user?.name ?? "Your profile"}</h2>
          <p className="truncate text-sm text-muted-foreground">{user?.email ?? "Manage your PryntKit account"}</p>
          <p className="mt-1 text-xs capitalize text-muted-foreground">{user?.accountType ?? "Personal"} account</p>
        </div>
        <Link to="/dashboard/settings" className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border px-4 text-sm font-medium transition-colors hover:bg-secondary">
          <Settings2 className="size-4" aria-hidden /> Edit profile and settings
        </Link>
      </section>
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
