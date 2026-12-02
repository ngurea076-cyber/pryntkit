"use client";

import { Button } from "@pryntkit/ui/components/button";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export function CustomizeButton({ templateId, slug }: { templateId: string; slug: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="grid gap-2">
      <Button
        size="lg"
        className="w-full"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            try {
              const { id } = await apiFetch<{ id: string }>("/designs", {
                method: "POST",
                body: JSON.stringify({ templateId }),
              });
              router.push(`/designs/${id}`);
            } catch (e) {
              if (e instanceof ApiError && e.status === 401) {
                router.push(`/sign-in?next=${encodeURIComponent(`/templates/${slug}`)}` as never);
                return;
              }
              setError(e instanceof Error ? e.message : "Something went wrong");
            }
          })
        }
      >
        Customize this template
      </Button>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
    </div>
  );
}
