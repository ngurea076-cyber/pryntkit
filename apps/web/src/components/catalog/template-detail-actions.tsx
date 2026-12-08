"use client";

import { Button } from "@pryntkit/ui/components/button";
import { FavoriteButton } from "@/components/catalog/favorite-button";
import { useRouter } from "next/navigation";

export function TemplateDetailActions({
  templateId,
  slug,
  initialFavorite,
  free,
}: {
  templateId: string;
  slug: string;
  initialFavorite: boolean;
  free: boolean;
}) {
  const router = useRouter();

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_28px_rgba(15,23,42,.10)] backdrop-blur-xl md:static md:z-auto md:border-0 md:bg-transparent md:px-0 md:pt-0 md:pb-0 md:shadow-none md:backdrop-blur-none">
      <div className="mx-auto grid max-w-lg grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-3 md:max-w-none">
        <FavoriteButton
          templateId={templateId}
          initial={initialFavorite}
          withLabel
          addLabel="Add to favourite"
          className="h-12 w-full rounded-xl px-2 text-[11px] sm:text-sm"
        />
        <Button
          size="lg"
          className="h-12 w-full rounded-xl"
          onClick={() => {
            if (free) router.push(`/templates/${slug}/edit` as never);
            else document.getElementById("template-access")?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
        >
          Customize
        </Button>
      </div>
    </div>
  );
}
