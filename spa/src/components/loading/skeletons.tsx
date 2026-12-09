import { Skeleton } from "@pryntkit/ui/components/primitives";

export function RouteSkeleton() {
  return (
    <main className="mx-auto grid min-h-[65svh] max-w-[1440px] content-start gap-6 px-4 py-10 sm:px-8" aria-label="Loading page" aria-busy="true">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-full max-w-xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <TemplateCardSkeletons count={8} />
    </main>
  );
}

export function TemplateCardSkeletons({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4" aria-label="Loading templates" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-[20px] border bg-white p-2.5">
          <Skeleton className="aspect-[4/4.8] w-full rounded-xl" />
          <div className="grid gap-2 px-1 pt-3 pb-1">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DesignCardSkeletons({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4" aria-label="Loading your designs" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-2xl border bg-white p-2.5">
          <Skeleton className="aspect-[4/4.8] w-full rounded-xl" />
          <div className="grid gap-2 px-1 pt-3 pb-1">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RowSkeletons({ count = 4 }: { count?: number }) {
  return (
    <div className="divide-y border-y" aria-label="Loading items" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-4 py-4">
          <Skeleton className="size-16 shrink-0 rounded-lg" />
          <div className="grid min-w-0 flex-1 gap-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/2" /></div>
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function BundleCardSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading bundles" aria-busy="true">
      {Array.from({ length: count }, (_, index) => <div key={index} className="grid gap-4 rounded-[1.75rem] border bg-white p-4"><Skeleton className="aspect-[4/3] w-full rounded-xl" /><Skeleton className="h-5 w-3/4" /><Skeleton className="h-4 w-1/2" /></div>)}
    </div>
  );
}
