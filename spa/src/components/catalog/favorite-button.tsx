import { cn } from "@pryntkit/ui/lib/utils";
import { Heart } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, ApiError } from "@/lib/api";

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
  const navigate = useNavigate();
  const location = useLocation();
  const [favorited, setFavorited] = useState(initial);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => setFavorited(initial), [initial]);

  function toggle() {
    const next = !favorited;
    setFavorited(next); // optimistic
    setError(false);
    startTransition(async () => {
      try {
        if (next) await api.post(`/templates/${templateId}/favorite`);
        else await api.del(`/templates/${templateId}/favorite`);
      } catch (e) {
        setFavorited(!next);
        if (e instanceof ApiError && e.status === 401) {
          navigate(`/sign-in?next=${encodeURIComponent(location.pathname)}`);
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
