import type { ReactNode } from "react";
import { isStaff } from "@pryntkit/auth/permissions";
import { CreatorUpsell } from "@/components/account/account-type-section";
import { requireSession } from "@/lib/session";

/** Event features are for creator accounts (and staff); others get a one-click switch. */
export default async function CreatorOnlyLayout({ children }: { children: ReactNode }) {
  const session = await requireSession("/dashboard");
  if (session.user.accountType !== "creator" && !isStaff(session.user.role)) return <CreatorUpsell />;
  return children;
}
