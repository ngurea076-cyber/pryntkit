import { Button } from "@pryntkit/ui/components/button";
import { useState, useTransition } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, apiFetch } from "@/lib/api";
import { designEditPath } from "@/lib/design-url";

export function CustomizeButton({ templateId, slug }: { templateId: string; slug: string }) {
  const navigate = useNavigate();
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
              const design = await apiFetch<{ id: string; slug: string }>("/designs", {
                method: "POST",
                body: JSON.stringify({ templateId }),
              });
              navigate(designEditPath(design));
            } catch (e) {
              if (e instanceof ApiError && e.status === 401) {
                navigate(`/sign-in?next=${encodeURIComponent(`/templates/${slug}`)}`);
                return;
              }
              setError(e instanceof Error ? e.message : "Something went wrong");
            }
          })
        }
      >
        Customize
      </Button>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
    </div>
  );
}
