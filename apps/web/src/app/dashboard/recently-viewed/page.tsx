import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { HistoryControls } from "@/components/dashboard/history-controls";
import { RecentlyViewedRow } from "@/components/dashboard/recently-viewed-row";
import type { RecentlyViewedItem } from "@/lib/dashboard-types";
import { userApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Recently viewed" };


export default async function RecentlyViewedPage() {
  const [history, prefs] = await Promise.all([
    userApi<{ data: RecentlyViewedItem[] }>("/me/recently-viewed", { returnTo: "/dashboard/recently-viewed" }),
    userApi<{ recentlyViewedEnabled: boolean }>("/me/preferences"),
  ]);

  return (
    <>
      <PageHeading title="Recently viewed" description="Only you can see your viewing history.">
        <HistoryControls enabled={prefs.recentlyViewedEnabled} hasItems={history.data.length > 0} />
      </PageHeading>

      {!prefs.recentlyViewedEnabled ? (
        <EmptyState title="History is turned off" body="Turn it back on to keep track of templates you open." />
      ) : history.data.length === 0 ? (
        <EmptyState
          title="Nothing here yet"
          body="Templates you open will appear here."
          action={{ href: "/templates", label: "Browse templates" }}
        />
      ) : (
        <RecentlyViewedRow items={history.data} removable />
      )}
    </>
  );
}
