"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * Swaps the single-use launch token for this browser's poster cookie, then opens the editor.
 * location.replace swaps this history entry, so the (already used) token doesn't stay in history.
 */
export function LaunchExchange({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const res = await fetch("/api/v1/launch/exchange", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await res.json().catch(() => null)) as { slug?: string; returnUrl?: string | null; message?: string } | null;
      if (!res.ok || !body?.slug) {
        setError(body?.message ?? "This poster link has expired or was already used. Go back to your ticket page and open it again.");
        return;
      }
      if (body.returnUrl) sessionStorage.setItem(`pryntkit:return:${body.slug}`, body.returnUrl);
      window.location.replace(`/events/${body.slug}`);
    })();
  }, [token]);

  return (
    <div className="mx-auto grid max-w-md justify-items-center gap-3 px-6 py-24 text-center">
      {error ? (
        <>
          <h1 className="text-xl font-medium">Link not valid</h1>
          <p className="text-sm text-muted-foreground" role="alert">
            {error}
          </p>
        </>
      ) : (
        <>
          <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground" role="status">
            Checking your ticket…
          </p>
        </>
      )}
    </div>
  );
}
