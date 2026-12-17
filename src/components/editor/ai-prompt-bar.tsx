"use client";

import { ArrowUp, Check, CircleAlert, Loader2, MessagesSquare, RotateCcw, Undo2, X } from "lucide-react";
import { useState } from "react";

import { Tooltip } from "@/components/ui/tooltip";
import type { ChatMessage, PendingJob } from "@/lib/ai/chat-store";
import { remainingLabel, waitProgress, waitStage } from "@/lib/ai/wait-estimate";
import { cn } from "@/lib/utils";
import { useElapsed } from "./ai-working";
import { AiStudioThumb } from "./ai-studio";
import { AiTargetPicker, useAiTarget } from "./ai-target";
import { useEditorApi, useScene } from "./editor-context";
import { MAX_PROMPT, MIN_PROMPT, useAiChat } from "./use-ai-chat";
import { FLOAT } from "./viewport-overlays";

const QUICK_STARTS = ["Polished chrome", "Brushed stainless steel", "White studio background", "Front view, soft shadow"] as const;

/**
 * Quick AI commands without leaving the viewport. It is the same conversation
 * as the assistant panel: results land there too, and "Open conversation"
 * jumps to the full history. Hidden while the assistant panel is open.
 */
export function AiPromptBar() {
  const { bridge } = useEditorApi();
  const activeTool = useScene((state) => state.activeTool);
  const ai = useAiChat();
  const target = useAiTarget();
  const [prompt, setPrompt] = useState("");
  const [focused, setFocused] = useState(false);
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  if (activeTool === "ai") return null;

  const last = ai.messages.at(-1);
  const result = !ai.pending && last?.role === "assistant" && last.id !== dismissedId ? last : null;
  const showStarts = focused && !prompt && ai.messages.length === 0 && !ai.pending;
  const canSend = ai.ready && !ai.pending && prompt.trim().length >= MIN_PROMPT;
  const openConversation = () => bridge.getState().setActiveTool("ai");

  function submit(text = prompt) {
    if (ai.send(text)) setPrompt("");
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-3 sm:p-4">
      <div className="pointer-events-auto w-full max-w-[38rem] space-y-2">
        {result && (
          <ResultCard
            message={result}
            canUndo={ai.canUndo(result)}
            onUndo={() => ai.undo(result)}
            onRetry={result.error ? () => ai.retry(result) : undefined}
            onOpen={openConversation}
            onDismiss={() => setDismissedId(result.id)}
          />
        )}

        {showStarts && (
          <div className="ai-overlay-in flex flex-wrap gap-1.5" aria-label="Suggestions">
            {QUICK_STARTS.map((text) => (
              <button
                key={text}
                type="button"
                // Keep focus in the input so the list doesn't vanish before the click lands.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => submit(text)}
                className={cn(FLOAT, "h-7 rounded-full px-3 text-xs font-medium text-[#3a3a40] transition-colors hover:bg-secondary")}
              >
                {text}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className={cn(
            FLOAT,
            "relative overflow-hidden rounded-xl transition-[box-shadow,border-color]",
            focused && "border-brand/40 shadow-[0_0_0_3px_rgba(37,99,235,0.12),0_4px_14px_-4px_rgba(0,0,0,0.1)]",
          )}
        >
          <div className="flex h-12 items-center gap-1.5 pr-1.5 pl-1.5">
            <Tooltip content={ai.messages.length ? "Open the conversation" : "Open the assistant"} side="top">
              <button
                type="button"
                onClick={openConversation}
                aria-label="Open the assistant panel"
                className="relative flex size-8 shrink-0 items-center justify-center rounded-lg text-[#6a6a72] outline-none transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand"
              >
                <MessagesSquare className="size-4" aria-hidden />
                {ai.messages.length > 0 && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-brand" aria-hidden />}
              </button>
            </Tooltip>

            <AiTargetPicker disabled={!!ai.pending} compact />

            {ai.pending ? (
              <PendingStatus job={ai.pending} />
            ) : (
              <>
                <label htmlFor="ai-prompt-input" className="sr-only">
                  Ask the assistant for a change
                </label>
                <input
                  id="ai-prompt-input"
                  value={prompt}
                  maxLength={MAX_PROMPT}
                  disabled={!ai.ready}
                  autoComplete="off"
                  onChange={(event) => setPrompt(event.target.value)}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") event.currentTarget.blur();
                  }}
                  placeholder={target ? `Change ${target.name}, e.g. brushed steel` : "Ask for any change, e.g. chrome on white"}
                  className="h-9 min-w-0 flex-1 bg-transparent px-1.5 text-sm outline-none placeholder:text-[#8b8b94] disabled:opacity-60"
                />
                {!focused && !prompt && (
                  <kbd className="hidden shrink-0 rounded border border-border px-1.5 font-sans text-[0.6875rem] text-[#8b8b94] sm:block" aria-hidden>
                    /
                  </kbd>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={!canSend}
              aria-label="Apply"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground outline-none transition-colors hover:bg-[#2a2a2e] focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 disabled:bg-secondary disabled:text-[#a1a1a8]"
            >
              {ai.pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
            </button>
          </div>
          {ai.pending && <PendingLine job={ai.pending} />}
        </form>
      </div>
    </div>
  );
}

function PendingStatus({ job }: { job: PendingJob }) {
  const elapsed = useElapsed(job);
  const progress = waitProgress(elapsed, job.estimateMs);
  return (
    <p className="flex min-w-0 flex-1 items-center justify-between gap-3 pl-0.5 pr-1.5 text-sm" role="status" aria-live="polite">
      <AiStudioThumb job={job} />
      <span className="min-w-0 flex-1 truncate font-medium">{waitStage(progress)}…</span>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{remainingLabel(elapsed, job.estimateMs)}</span>
    </p>
  );
}

function PendingLine({ job }: { job: PendingJob }) {
  const elapsed = useElapsed(job);
  const progress = waitProgress(elapsed, job.estimateMs);
  return (
    <div
      role="progressbar"
      aria-label="Assistant progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      className="absolute inset-x-0 bottom-0 h-0.5 bg-brand/10"
    >
      <div className="h-full bg-brand transition-[width] duration-200 ease-linear" style={{ width: `${Math.max(3, progress * 100)}%` }} />
    </div>
  );
}

/** The latest answer, right above the bar: what changed, with Undo. */
function ResultCard({
  message,
  canUndo,
  onUndo,
  onRetry,
  onOpen,
  onDismiss,
}: {
  message: ChatMessage;
  canUndo: boolean;
  onUndo: () => void;
  onRetry?: () => void;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const changes = message.changes ?? [];
  const shown = changes.slice(0, 4);
  const sceneLabels = (message.sceneLabels ?? []).slice(0, Math.max(0, 3 - shown.length));
  const hiddenCount = changes.length - shown.length + (message.sceneLabels?.length ?? 0) - sceneLabels.length;

  return (
    <div className={cn(FLOAT, "ai-overlay-in rounded-xl px-3 py-2.5")} role="status" aria-live="polite">
      <div className="flex items-start gap-2.5">
        <span
          className={cn(
            "mt-px flex size-5 shrink-0 items-center justify-center rounded-full",
            message.error ? "bg-destructive/10 text-destructive" : message.undone ? "bg-secondary text-muted-foreground" : "bg-[#e8f7ee] text-success",
          )}
          aria-hidden
        >
          {message.error ? <CircleAlert className="size-3.5" /> : message.undone ? <Undo2 className="size-3" /> : <Check className="size-3.5" strokeWidth={2.5} />}
        </span>
        <p className={cn("line-clamp-1 min-w-0 flex-1 text-[0.8125rem] leading-relaxed", message.error && "text-destructive")} title={message.text}>
          {message.undone ? "Undone. Your previous materials are back." : message.text}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-mt-0.5 -mr-0.5 flex size-6 shrink-0 items-center justify-center rounded-md text-[#8b8b94] transition-colors hover:bg-secondary hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-7.5">
        {!message.undone &&
          shown.map((change) => (
            <span key={change.key} className="flex h-6 items-center gap-1.5 rounded-md bg-secondary pr-2 pl-1.5 text-xs">
              <span aria-hidden className="size-3 rounded-full ring-1 ring-black/10" style={{ background: change.override.baseColor }} />
              <span className="max-w-[8rem] truncate font-medium">{change.name}</span>
            </span>
          ))}
        {!message.undone &&
          sceneLabels.map((label) => (
            <span key={label} className="flex h-6 max-w-[11rem] items-center rounded-md bg-secondary px-2 text-xs font-medium">
              <span className="truncate">{label}</span>
            </span>
          ))}
        {!message.undone && hiddenCount > 0 && <span className="px-1 text-xs text-muted-foreground">+{hiddenCount}</span>}
        <span className="ml-auto flex items-center gap-1">
          {canUndo && (
            <button type="button" onClick={onUndo} className="flex h-6 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors hover:bg-secondary">
              <Undo2 className="size-3" aria-hidden /> Undo
            </button>
          )}
          {onRetry && (
            <button type="button" onClick={onRetry} className="flex h-6 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors hover:bg-secondary">
              <RotateCcw className="size-3" aria-hidden /> Try again
            </button>
          )}
          <button type="button" onClick={onOpen} className="h-6 rounded-md px-2 text-xs font-medium text-[#55555c] transition-colors hover:bg-secondary hover:text-foreground">
            Details
          </button>
        </span>
      </div>
    </div>
  );
}
