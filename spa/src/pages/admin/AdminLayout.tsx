import { useEffect } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { can } from "../../lib/permissions";
import { Section, Spinner } from "../../components/ui";

const groups: { heading: string; items: { to: string; label: string; resource: string; action: string }[] }[] = [
  {
    heading: "Insights",
    items: [{ to: "/admin/reports", label: "Reports", resource: "analytics", action: "read" }],
  },
  {
    heading: "Catalogue",
    items: [
      { to: "/admin/templates", label: "Templates", resource: "template", action: "read" },
      { to: "/admin/categories", label: "Categories", resource: "template", action: "read" },
      { to: "/admin/bundles", label: "Bundles", resource: "bundle", action: "read" },
      // { to: "/admin/pricing", label: "Print pricing", resource: "printCatalog", action: "read" }, // PHASE 2 (printing)
    ],
  },
  {
    heading: "Website",
    items: [
      { to: "/admin/blog", label: "Blog", resource: "campaign", action: "read" },
      { to: "/admin/hero", label: "Homepage images", resource: "campaign", action: "read" },
      { to: "/admin/tools", label: "Tools menu", resource: "campaign", action: "read" },
      { to: "/admin/banners", label: "Banners", resource: "campaign", action: "read" },
    ],
  },
  {
    heading: "Sales & marketing",
    items: [
      { to: "/admin/orders", label: "Orders & payments", resource: "order", action: "read" },
      { to: "/admin/print-orders", label: "Print orders", resource: "printOrder", action: "read" },
      { to: "/admin/promotions", label: "Promotions & offers", resource: "campaign", action: "read" },
    ],
  },
  {
    heading: "People",
    items: [
      { to: "/admin/users", label: "Users & roles", resource: "customer", action: "read" },
      { to: "/admin/messages", label: "Contact messages", resource: "support", action: "read" },
    ],
  },
];

export function AdminLayout() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && (!user || !user.isStaff)) navigate("/");
  }, [loading, user, navigate]);

  if (loading || !user?.isStaff) return <Spinner />;

  return (
    <Section className="grid gap-8 py-8 md:grid-cols-[210px_1fr]">
      <aside className="h-fit">
        <NavLink to="/admin" end className={({ isActive }) => `mb-4 block text-sm font-medium ${isActive ? "text-primary" : "hover:text-primary"}`}>
          Overview
        </NavLink>
        {groups.map((g) => {
          const items = g.items.filter((i) => can(user.roles, i.resource, i.action));
          if (items.length === 0) return null;
          return (
            <div key={g.heading} className="mb-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.heading}</p>
              <nav className="grid gap-1">
                {items.map((i) => (
                  <NavLink key={i.to} to={i.to} className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm ${isActive ? "bg-secondary text-primary" : "hover:bg-secondary"}`}>
                    {i.label}
                  </NavLink>
                ))}
              </nav>
            </div>
          );
        })}
      </aside>
      <div className="min-w-0">
        <Outlet />
      </div>
    </Section>
  );
}
