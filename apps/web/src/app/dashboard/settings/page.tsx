import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Badge } from "@pryntkit/ui/components/primitives";
import { parseRoles, ROLE_LABELS } from "@pryntkit/auth/permissions";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { AccountTypeSection } from "@/components/account/account-type-section";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { DeleteAccountSection } from "@/components/account/delete-account";
import { ProfileForm } from "@/components/account/profile-form";
import { SessionsList } from "@/components/account/sessions-list";
import { auth } from "@/lib/auth";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ verified?: string; error?: string; deleted?: string }>;
}) {
  const session = await requireSession("/dashboard/settings");
  const params = await searchParams;
  // Better Auth only lists devices for a recently signed-in session ("fresh", under a day old).
  // Older sessions still see the page; the devices section asks them to sign in again.
  const sessions = await auth.api.listSessions({ headers: await headers() }).catch((e: unknown) => {
    if ((e as { body?: { code?: string } }).body?.code === "SESSION_NOT_FRESH") return null;
    throw e;
  });
  const { user } = session;

  return (
    <div className="grid max-w-3xl gap-8">
      <div className="space-y-2">
        <h1 className="text-[28px] font-medium">Account settings</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{user.email}</span>
          {parseRoles(user.role).map((r) => (
            <Badge key={r} variant={r === "customer" ? "secondary" : "default"}>
              {ROLE_LABELS[r]}
            </Badge>
          ))}
        </div>
      </div>

      {params.verified === "1" && !params.error && (
        <Alert variant="success">
          <AlertDescription>Your email address is verified. Welcome to PryntKit!</AlertDescription>
        </Alert>
      )}
      {params.error && (
        <Alert variant="destructive">
          <AlertDescription>That link is invalid or has expired. Please request a new one.</AlertDescription>
        </Alert>
      )}

      <ProfileForm defaultValues={{ name: user.name, phone: user.phone ?? "" }} />
      <AccountTypeSection current={user.accountType === "creator" ? "creator" : "personal"} />
      <ChangePasswordForm />
      <SessionsList
        currentToken={session.session.token}
        sessions={sessions?.map((s) => ({
          id: s.id,
          token: s.token,
          userAgent: s.userAgent ?? null,
          ipAddress: s.ipAddress ?? null,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        })) ?? null}
      />
      <DeleteAccountSection />
    </div>
  );
}
