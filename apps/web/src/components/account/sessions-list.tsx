"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Badge } from "@pryntkit/ui/components/primitives";
import { Monitor, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { SettingsSection } from "./section";

interface SessionRow {
  id: string;
  token: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  updatedAt: string;
}

function describeAgent(ua: string | null): { label: string; mobile: boolean } {
  if (!ua) return { label: "Unknown device", mobile: false };
  const mobile = /Mobile|Android|iPhone|iPad/i.test(ua);
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "Unknown OS";
  return { label: `${browser} on ${os}`, mobile };
}

const dateFormat = new Intl.DateTimeFormat("en-KE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Nairobi",
});

export function SessionsList({ sessions, currentToken }: { sessions: SessionRow[] | null; currentToken: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (sessions === null) {
    return (
      <SettingsSection title="Signed-in devices" description="Sign out of devices you don't recognise.">
        <div className="grid gap-3 rounded-lg border p-4 text-sm">
          <p>For your security, sign in again to see and manage the devices signed in to your account.</p>
          <Button
            variant="outline"
            className="justify-self-start"
            loading={pending === "reauth"}
            onClick={async () => {
              setPending("reauth");
              await authClient.signOut();
              router.push("/sign-in?next=%2Fdashboard%2Fsettings");
            }}
          >
            Sign in again
          </Button>
        </div>
      </SettingsSection>
    );
  }

  async function revoke(token: string) {
    setPending(token);
    setError(null);
    const { error } = await authClient.revokeSession({ token });
    setPending(null);
    if (error) setError("Couldn't sign out that device. Try again.");
    router.refresh();
  }

  async function revokeOthers() {
    setPending("others");
    setError(null);
    const { error } = await authClient.revokeOtherSessions();
    setPending(null);
    if (error) setError("Couldn't sign out other devices. Try again.");
    router.refresh();
  }

  const others = sessions.filter((s) => s.token !== currentToken);

  return (
    <SettingsSection title="Signed-in devices" description="Sign out of devices you don't recognise.">
      <ul className="divide-y rounded-lg border">
        {sessions.map((s) => {
          const { label, mobile } = describeAgent(s.userAgent);
          const Icon = mobile ? Smartphone : Monitor;
          const current = s.token === currentToken;
          return (
            <li key={s.id} className="flex items-center justify-between gap-4 p-4">
              <div className="flex items-start gap-3">
                <Icon className="mt-0.5 size-5 text-muted-foreground" aria-hidden />
                <div className="text-sm">
                  <div className="flex items-center gap-2 font-medium">
                    {label}
                    {current && <Badge variant="success">This device</Badge>}
                  </div>
                  <div className="text-muted-foreground">
                    {s.ipAddress ?? "Unknown IP"} · last active {dateFormat.format(new Date(s.updatedAt))}
                  </div>
                </div>
              </div>
              {!current && (
                <Button
                  variant="outline"
                  size="sm"
                  loading={pending === s.token}
                  onClick={() => void revoke(s.token)}
                >
                  Sign out
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      {others.length > 0 && (
        <Button
          variant="outline"
          className="mt-4"
          loading={pending === "others"}
          onClick={() => void revokeOthers()}
        >
          Sign out of all other devices
        </Button>
      )}
    </SettingsSection>
  );
}
