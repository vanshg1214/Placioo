/**
 * How long an AI request is likely to take, learned from this browser's last
 * few requests (median, so one slow call doesn't skew it), plus the progress
 * stages shown while waiting.
 */

const STORAGE_KEY = "placioo.ai.durations.v1";
const KEEP = 8;
export const DEFAULT_WAIT_MS = 12_000;
const MIN_MS = 5_000;
const MAX_MS = 60_000;

function read(): number[] {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0) : [];
  } catch {
    return [];
  }
}

export function medianWaitMs(samples: readonly number[]): number {
  if (samples.length === 0) return DEFAULT_WAIT_MS;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  // A little headroom: finishing early feels better than running over.
  return Math.min(MAX_MS, Math.max(MIN_MS, Math.round(median * 1.15)));
}

export function estimateWaitMs(): number {
  return medianWaitMs(read());
}

export function recordWaitMs(durationMs: number): void {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify([...read(), Math.round(durationMs)].slice(-KEEP)));
  } catch {
    // Storage full or blocked: the default estimate still works.
  }
}

/**
 * Progress from 0 to 1 for a request expected to take `estimateMs`. Reaches
 * 90% at the estimate, then creeps towards 98% so the bar never looks stuck
 * or claims to be done before the answer arrives.
 */
export function waitProgress(elapsedMs: number, estimateMs: number): number {
  if (elapsedMs <= 0) return 0;
  if (elapsedMs < estimateMs) return 0.9 * (elapsedMs / estimateMs);
  return 0.9 + 0.08 * (1 - Math.exp(-(elapsedMs - estimateMs) / 8_000));
}

export const WAIT_STAGES = [
  { until: 0.2, label: "Looking at your model" },
  { until: 0.45, label: "Understanding the request" },
  { until: 0.8, label: "Working out the changes" },
  { until: 1.01, label: "Applying changes" },
] as const;

export function waitStage(progress: number): string {
  return (WAIT_STAGES.find((stage) => progress < stage.until) ?? WAIT_STAGES[WAIT_STAGES.length - 1]).label;
}

/** "About 8 seconds left", or "Almost done…" once past the estimate. */
export function remainingLabel(elapsedMs: number, estimateMs: number): string {
  const left = Math.ceil((estimateMs - elapsedMs) / 1000);
  if (left <= 1) return "Almost done…";
  return `About ${left} seconds left`;
}
