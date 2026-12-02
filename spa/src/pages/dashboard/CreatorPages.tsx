import { Link } from "react-router-dom";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";

/**
 * Custom poster-template builder and ticketing integrations are advanced creator tools that are
 * not part of this hosting build. The nav links resolve here rather than 404.
 */
export function Integrations() {
  return (
    <>
      <PageHeading title="Integrations & ticket access" description="Connect your ticketing system so only verified ticket holders can create restricted posters.">
        <Link to="/developers" className="text-sm underline underline-offset-4">
          Developer docs
        </Link>
      </PageHeading>
      <EmptyState
        title="Coming soon"
        body="Ticketing integrations and API keys are being rolled out. Event campaigns with link or invite access are available now."
        action={{ href: "/dashboard/events", label: "Go to Event posters" }}
      />
    </>
  );
}
