import type { Metadata } from "next";
import { LaunchExchange } from "@/components/events/launch-exchange";

export const metadata: Metadata = { title: "Opening your poster", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Landing page for single-use launch links from ticketing websites. */
export default async function LaunchPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <LaunchExchange token={token} />;
}
