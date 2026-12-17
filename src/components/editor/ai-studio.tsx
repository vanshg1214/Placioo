"use client";

import { Box, Check } from "lucide-react";
import { useEffect, useState } from "react";

import type { PendingJob } from "@/lib/ai/chat-store";
import { remainingLabel, WAIT_STAGES, waitProgress } from "@/lib/ai/wait-estimate";
import { cn } from "@/lib/utils";
import { useElapsed } from "./ai-working";

/**
 * What the user sees while the assistant works: a snapshot of their model on
 * a small stage, scanned under a measuring grid, with the steps ticking off.
 * The real viewport stays untouched so they can keep looking around.
 */
export function AiStudioCard({ job }: { job: PendingJob }) {
  const elapsed = useElapsed(job);
  const progress = waitProgress(elapsed, job.estimateMs);
  const current = Math.max(0, WAIT_STAGES.findIndex((stage) => progress < stage.until));

  return (
    <div className="ai-overlay-in overflow-hidden rounded-xl border bg-background" role="status" aria-live="polite">
      <div className="relative aspect-[16/10] overflow-hidden bg-viewport">
        {job.preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local data URL snapshot, not a remote image
          <img src={job.preview} alt="" className="ai-drift absolute inset-0 size-full object-cover" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-[#b5b5ba]">
            <Box className="size-10" strokeWidth={1.25} aria-hidden />
          </div>
        )}
        <div className="ai-grid" aria-hidden />
        <div className="ai-scan" aria-hidden />
        <Corners />
        <div className="absolute top-2.5 left-2.5 flex h-6 items-center gap-1.5 rounded-md bg-white/90 px-2 text-[0.6875rem] font-medium text-[#3a3a40] shadow-[0_1px_2px_rgba(0,0,0,0.06)] backdrop-blur-sm">
          <span className="ai-pulse-dot size-1.5 rounded-full bg-brand" aria-hidden />
          Working on your model
        </div>
        <span className="absolute right-2.5 bottom-2.5 rounded-md bg-white/90 px-2 py-0.5 text-[0.6875rem] tabular-nums text-muted-foreground backdrop-blur-sm">
          {remainingLabel(elapsed, job.estimateMs)}
        </span>
      </div>

      <div className="space-y-3 px-3.5 pt-3 pb-3.5">
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">“{job.prompt}”</p>
        <ol className="space-y-1.5">
          {WAIT_STAGES.map((stage, index) => {
            const state = index < current ? "done" : index === current ? "active" : "next";
            return (
              <li key={stage.label} className="flex items-center gap-2.5 text-[0.8125rem]">
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full transition-colors duration-300",
                    state === "done" && "bg-brand text-white",
                    state === "active" && "border border-brand/40",
                    state === "next" && "border border-border",
                  )}
                  aria-hidden
                >
                  {state === "done" && <Check className="size-2.5" strokeWidth={3} />}
                  {state === "active" && <span className="ai-pulse-dot size-1.5 rounded-full bg-brand" />}
                </span>
                <span
                  className={cn(
                    "transition-colors duration-300",
                    state === "active" ? "font-medium text-foreground" : state === "done" ? "text-[#55555c]" : "text-[#a1a1a8]",
                  )}
                >
                  {stage.label}
                </span>
              </li>
            );
          })}
        </ol>
        <div
          role="progressbar"
          aria-label="Assistant progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="h-0.5 overflow-hidden rounded-full bg-secondary"
        >
          <div className="h-full bg-brand transition-[width] duration-200 ease-linear" style={{ width: `${Math.max(3, progress * 100)}%` }} />
        </div>
      </div>
    </div>
  );
}

/** A tiny version of the same stage for the floating prompt bar. */
export function AiStudioThumb({ job }: { job: PendingJob }) {
  return (
    <span className="relative block size-8 shrink-0 overflow-hidden rounded-md bg-viewport ring-1 ring-black/5" aria-hidden>
      {job.preview && (
        // eslint-disable-next-line @next/next/no-img-element -- a local data URL snapshot
        <img src={job.preview} alt="" className="absolute inset-0 size-full scale-125 object-contain" />
      )}
      <span className="ai-scan" />
    </span>
  );
}

/** Viewfinder corners framing the model. */
function Corners() {
  const corner = "absolute size-3.5 border-brand/60";
  return (
    <div className="pointer-events-none absolute inset-5" aria-hidden>
      <span className={cn(corner, "top-0 left-0 rounded-tl-sm border-t border-l")} />
      <span className={cn(corner, "top-0 right-0 rounded-tr-sm border-t border-r")} />
      <span className={cn(corner, "bottom-0 left-0 rounded-bl-sm border-b border-l")} />
      <span className={cn(corner, "right-0 bottom-0 rounded-br-sm border-r border-b")} />
    </div>
  );
}

/** How long the "after" image takes to wipe in. */
const WIPE_MS = 900;

/**
 * Before and after in one frame: the "after" wipes in once, then the divider
 * can be dragged to compare.
 */
export function BeforeAfter({ before, after, dimmed }: { before: string; after?: string; dimmed?: boolean }) {
  // Starts fully "before" (after clipped away), then sweeps to the middle.
  const [split, setSplit] = useState(100);
  const [wiping, setWiping] = useState(true);

  useEffect(() => {
    if (!after) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const start = window.requestAnimationFrame(() => setSplit(50));
    const end = window.setTimeout(() => setWiping(false), reduced ? 0 : WIPE_MS);
    return () => {
      window.cancelAnimationFrame(start);
      window.clearTimeout(end);
    };
  }, [after]);

  return (
    <div className={cn("relative aspect-[16/10] overflow-hidden rounded-lg border bg-viewport select-none", dimmed && "opacity-50")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local data URL snapshots */}
      <img src={before} alt="Before the change" className="absolute inset-0 size-full object-cover" draggable={false} />
      {after ? (
        <>
          <div
            className="absolute inset-0"
            style={{
              clipPath: `inset(0 0 0 ${split}%)`,
              transition: wiping ? `clip-path ${WIPE_MS}ms cubic-bezier(0.65, 0, 0.35, 1)` : undefined,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- local data URL snapshots */}
            <img src={after} alt="After the change" className="absolute inset-0 size-full object-cover" draggable={false} />
          </div>
          <div
            className="pointer-events-none absolute inset-y-0 w-px bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,0.15)]"
            style={{ left: `${split}%`, transition: wiping ? `left ${WIPE_MS}ms cubic-bezier(0.65, 0, 0.35, 1)` : undefined }}
            aria-hidden
          >
            <span className="absolute top-1/2 left-1/2 flex h-6 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-0.5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)]">
              <span className="h-2.5 w-px bg-[#a1a1a8]" />
              <span className="h-2.5 w-px bg-[#a1a1a8]" />
            </span>
          </div>
          {!wiping && (
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              onChange={(event) => setSplit(Number(event.target.value))}
              aria-label="Compare before and after"
              className="absolute inset-0 size-full cursor-ew-resize opacity-0"
            />
          )}
          <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-white/90 px-1.5 py-0.5 text-[0.6875rem] font-medium text-[#55555c]">
            Before
          </span>
          <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-white/90 px-1.5 py-0.5 text-[0.6875rem] font-medium text-[#55555c]">
            After
          </span>
        </>
      ) : (
        <div className="ai-shimmer absolute inset-0 overflow-hidden" aria-label="Rendering the result" />
      )}
    </div>
  );
}
