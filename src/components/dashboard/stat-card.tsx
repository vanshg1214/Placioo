import type { LucideIcon } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: number | undefined;
  icon: LucideIcon;
  /** Tailwind classes for the icon chip (soft background + matching foreground). */
  tone?: string;
  /** A short line under the number, e.g. what the figure counts. */
  hint?: string;
}

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "text-muted-foreground",
  hint,
}: StatCardProps) {
  return (
    <div className="rounded-xl border bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-sm font-medium text-muted-foreground">{label}</p>
        <span className={cn("flex size-5 shrink-0 items-center justify-center", tone)}>
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      {value === undefined ? (
        <Skeleton className="mt-3 h-9 w-14" />
      ) : (
        <p className="mt-3 text-[1.75rem] leading-none sm:text-[2rem] font-semibold tracking-[-0.03em] text-foreground tabular-nums">
          {value}
        </p>
      )}
      {hint && <p className="mt-2.5 hidden text-xs text-muted-foreground sm:block">{hint}</p>}
    </div>
  );
}
