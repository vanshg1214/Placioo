import { AlertCircle, Check, Loader2 } from "lucide-react";

import type { SaveStatus } from "@/lib/editor/autosave";
import { cn } from "@/lib/utils";

const CONFIG = {
  saved: { label: "Saved", icon: Check },
  unsaved: { label: "Unsaved", icon: null },
  saving: { label: "Saving…", icon: Loader2 },
  error: { label: "Couldn't save", icon: AlertCircle },
} as const;

/** Live save state for the dark editor bar. Announced politely to screen readers; offers a retry on failure. */
export function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  const { label, icon: Icon } = CONFIG[status];
  return (
    <div className="flex items-center gap-2" role="status" aria-live="polite">
      <span className={cn("flex items-center gap-2 text-[0.8125rem]", status === "error" ? "text-[#ff8a8a]" : "text-studio-muted")}>
        {Icon ? (
          <Icon className={cn("size-4", status === "saving" && "animate-spin")} aria-hidden />
        ) : (
          <span className="size-1.5 rounded-full bg-[#e0a43a]" aria-hidden />
        )}
        <span className="hidden sm:inline">{label}</span>
        <span className="sr-only sm:hidden">{label}</span>
      </span>
      {status === "error" && (
        <button
          type="button"
          onClick={onRetry}
          className="h-8 rounded-md border border-studio-border px-3 text-[0.8125rem] font-medium text-studio-foreground transition-colors hover:bg-studio-hover"
        >
          Retry
        </button>
      )}
    </div>
  );
}
