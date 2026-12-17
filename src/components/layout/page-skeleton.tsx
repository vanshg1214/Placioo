import { Skeleton } from "@/components/ui/skeleton";

/** Full-screen placeholder shown while the session or route data resolves. */
export function PageSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center" aria-busy="true">
      <div className="w-full max-w-xs space-y-3 px-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
        <span className="sr-only">Loading your workspace…</span>
      </div>
    </div>
  );
}
