import type { ReactNode } from "react";

/** Minimal, centred single-column layout for authentication screens. */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex justify-center px-5 py-16 sm:py-24">
      <div className="grid w-full max-w-sm gap-8">
        <div className="grid gap-2">
          <h1 className="text-[32px] font-medium">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {children}
        {footer && <div className="border-t pt-6 text-center text-sm text-muted-foreground">{footer}</div>}
      </div>
    </div>
  );
}
