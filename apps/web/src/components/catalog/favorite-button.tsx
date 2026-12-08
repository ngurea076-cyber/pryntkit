"use client";

import { cn } from "@pryntkit/ui/lib/utils";
import { Heart } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export function FavoriteButton({
  templateId,
  initial,
  className,
  withLabel,
  addLabel = "Save",
  savedLabel = "Saved",
}: {
  templateId: string;
  initial: boolean;
  className?: string;
  withLabel?: boolean;
  addLabel?: string;
  savedLabel?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [favorited, setFavorited] = useState(initial);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !favorited;
    setFavorited(next); // optimistic
    setError(false);
    startTransition(async () => {
      try {
        await apiFetch(`/me/favorites/${templateId}`, { method: next ? "PUT" : "DELETE" });
        router.refresh();
      } catch (e) {
        setFavorited(!next);
        if (e instanceof ApiError && e.status === 401) {
          router.push(`/sign-in?next=${encodeURIComponent(pathname)}` as never);
          return;
        }
        setError(true);
      }
    });
  }

  const label = favorited ? "Remove from favorites" : "Save to favorites";
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={favorited}
      aria-label={withLabel ? undefined : label}
      title={error ? "Couldn't update favorites. Try again." : label}
      className={cn(
        withLabel
          ? "inline-flex h-10 items-center justify-center gap-2 rounded-md bg-secondary px-5 text-sm font-medium transition-colors hover:bg-secondary-hover"
          : "flex size-9 items-center justify-center rounded-full bg-white/90 backdrop-blur-sm transition-colors hover:bg-white",
        className,
      )}
    >
      <Heart className={cn("size-4", favorited && "fill-current text-destructive", error && "text-destructive")} aria-hidden />
      {withLabel && (favorited ? savedLabel : addLabel)}
    </button>
  );
}
