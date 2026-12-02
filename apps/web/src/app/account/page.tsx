import { redirect } from "next/navigation";

/** Account settings moved into the dashboard; keep old links (and email callbacks) working. */
export default async function AccountRedirect({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const qs = new URLSearchParams(await searchParams).toString();
  redirect(`/dashboard/settings${qs ? `?${qs}` : ""}` as never);
}
