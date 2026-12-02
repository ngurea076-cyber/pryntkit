import { hasPermission } from "@pryntkit/auth/permissions";
import { Badge } from "@pryntkit/ui/components/primitives";
import type { Metadata } from "next";
import { AdminHeading, dateTime } from "@/components/admin/admin-ui";
import { BannerForm, type AdminBanner } from "@/components/admin/banner-form";
import { userApi } from "@/lib/server-api";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Banners" };

const PLACEMENT_LABEL: Record<AdminBanner["placement"], string> = {
  ANNOUNCEMENT_BAR: "Announcement bar (top of every page)",
  HOME_PROMO: "Homepage promo panel",
  TEMPLATES_TOP: "Above template listings",
};

function liveState(b: AdminBanner, now: number) {
  if (!b.isActive) return { label: "off", variant: "secondary" as const };
  if (b.startsAt && Date.parse(b.startsAt) > now) return { label: "scheduled", variant: "outline" as const };
  if (b.endsAt && Date.parse(b.endsAt) <= now) return { label: "ended", variant: "secondary" as const };
  return { label: "live", variant: "success" as const };
}

export default async function AdminBannersPage() {
  const session = await requireStaff("/admin/banners", { campaign: ["read"] });
  const { data } = await userApi<{ data: AdminBanner[] }>("/admin/banners");
  const canManage = hasPermission(session.user.role, { campaign: ["manage"] });
  // eslint-disable-next-line react-hooks/purity -- server component, rendered per request
  const now = Date.now();

  return (
    <div className="grid gap-6">
      <AdminHeading title="Banners" description="Announcements and promotions shown on the website. Changes appear within about 30 seconds.">
        {canManage && <BannerForm />}
      </AdminHeading>
      {(Object.keys(PLACEMENT_LABEL) as AdminBanner["placement"][]).map((placement) => {
        const rows = data.filter((b) => b.placement === placement);
        return (
          <section key={placement} className="grid gap-3">
            <h2 className="text-lg font-medium">{PLACEMENT_LABEL[placement]}</h2>
            {rows.length === 0 ? (
              <p className="rounded-md bg-surface px-4 py-6 text-sm text-muted-foreground">No banners here.</p>
            ) : (
              <ul className="divide-y border-y">
                {rows.map((b) => {
                  const state = liveState(b, now);
                  return (
                    <li key={b.id} className="flex flex-wrap items-center gap-4 py-3">
                      <span className="size-8 shrink-0 rounded" style={{ backgroundColor: b.backgroundColor }} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{b.title}</span>
                          <Badge variant={state.variant}>{state.label}</Badge>
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {b.body ?? ""}
                          {b.startsAt && ` · from ${dateTime.format(new Date(b.startsAt))}`}
                          {b.endsAt && ` · until ${dateTime.format(new Date(b.endsAt))}`}
                        </p>
                      </div>
                      {canManage && <BannerForm banner={b} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
