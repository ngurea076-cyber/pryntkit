import { Button } from "@pryntkit/ui/components/button";
import { Link } from "react-router-dom";

export function EmptyState({ title, body, action }: { title: string; body: string; action?: { href: string; label: string } }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed border-[#dfe3ee] bg-white px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && (
        <Button asChild variant="default" className="mt-2">
          <Link to={action.href}>{action.label}</Link>
        </Button>
      )}
    </div>
  );
}

export function PageHeading({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-7">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}
