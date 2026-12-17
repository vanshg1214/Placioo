"use client";

import { useEffect, useState } from "react";

import { remainingLabel, waitProgress, waitStage } from "@/lib/ai/wait-estimate";
import { cn } from "@/lib/utils";

interface Job {
  startedAt: number;
  estimateMs: number;
}

/** Elapsed time of a running job, ticking a few times a second. */
export function useElapsed(job: Job | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!job) return;
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [job]);
  return job ? Math.max(0, now - job.startedAt) : 0;
}

export function WaitProgress({ job, className }: { job: Job; className?: string }) {
  const elapsed = useElapsed(job);
  const progress = waitProgress(elapsed, job.estimateMs);
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="font-medium text-foreground">{waitStage(progress)}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{remainingLabel(elapsed, job.estimateMs)}</span>
      </div>
      <div
        role="progressbar"
        aria-label="AI progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        className="h-1 overflow-hidden rounded-full bg-secondary"
      >
        <div
          className="h-full rounded-full bg-brand transition-[width] duration-200 ease-linear"
          style={{ width: `${Math.max(3, progress * 100)}%` }}
        />
      </div>
    </div>
  );
}
