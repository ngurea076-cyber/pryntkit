"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Checkbox, Label } from "@pryntkit/ui/components/primitives";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { apiFetch } from "@/lib/api";

export function HistoryControls({ enabled, hasItems }: { enabled: boolean; hasItems: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      setError(null);
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Label className="font-normal">
        <Checkbox
          checked={enabled}
          disabled={pending}
          onCheckedChange={(v) =>
            run(() =>
              apiFetch("/me/preferences", { method: "PATCH", body: JSON.stringify({ recentlyViewedEnabled: v === true }) }),
            )
          }
        />
        Keep viewing history
      </Label>
      {hasItems && (
        <Button variant="secondary" size="sm" loading={pending} onClick={() => run(() => apiFetch("/me/recently-viewed", { method: "DELETE" }))}>
          Clear history
        </Button>
      )}
      {error && <p className="w-full text-sm text-destructive">{error}</p>}
    </div>
  );
}

export function RemoveFromHistory({ templateId, title }: { templateId: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Remove ${title} from history`}
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          await apiFetch(`/me/recently-viewed/${templateId}`, { method: "DELETE" }).catch(() => undefined);
          router.refresh();
        })
      }
    >
      {!pending && <X />}
    </Button>
  );
}
