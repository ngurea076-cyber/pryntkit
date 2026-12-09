import { Link } from "react-router-dom";
import { formatKsh } from "../lib/api";
import type { TemplateCardData } from "../lib/types";
import { Pill } from "./ui";

export function TemplateCard({ template }: { template: TemplateCardData }) {
  return (
    <Link
      to={template.access === "FREE" ? `/templates/${template.slug}/edit` : `/templates/${template.slug}?purchase=1`}
      className="group flex flex-col overflow-hidden rounded-[5px] border border-border bg-card shadow-card transition-shadow hover:shadow-float"
    >
      <div className="relative aspect-[3/4] overflow-hidden bg-surface">
        {template.previewUrl && template.previewUrl !== "/placeholder.svg" ? (
          <img src={template.previewUrl} alt={template.title} className="size-full object-cover transition-transform group-hover:scale-[1.03]" />
        ) : (
          <div className="flex size-full items-center justify-center bg-grid-pattern text-muted-foreground">
            <span className="text-xs">{template.sizeLabel}</span>
          </div>
        )}
        <div className="absolute left-2 top-2">
          {template.access === "FREE" ? <Pill tone="free">Free</Pill> : <Pill tone="premium">{formatKsh(template.priceCents)}</Pill>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-1 text-sm font-medium">{template.title}</h3>
        <p className="text-xs text-muted-foreground">{template.category?.name ?? template.sizeLabel}</p>
      </div>
    </Link>
  );
}
