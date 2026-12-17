"use client";

import { ArrowUp, Loader2, RotateCcw, SquarePen, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Tooltip } from "@/components/ui/tooltip";
import type { ChatMessage } from "@/lib/ai/chat-store";
import { estimateWaitMs } from "@/lib/ai/wait-estimate";
import { cn } from "@/lib/utils";
import { AiTargetPicker, useAiTarget } from "../ai-target";
import { AiStudioCard, BeforeAfter } from "../ai-studio";
import { MaterialBall } from "../material-ball";
import { MAX_PROMPT, MIN_PROMPT, useAiChat } from "../use-ai-chat";

const SUGGESTIONS = [
  "Make this silver stainless steel with reflections, like a real tap",
  "Polished chrome on a pure white background, front view",
  "Set it up like a studio product photo with soft shadows",
  "Make it 30 cm tall and rest it on the floor",
] as const;

/**
 * The full conversation with the assistant: history, explanations of each
 * change and undo. Shares its conversation with the floating prompt bar.
 */
export function AiChatPanel() {
  const ai = useAiChat();
  const target = useAiTarget();
  const [prompt, setPrompt] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const canSend = ai.ready && !ai.pending && prompt.trim().length >= MIN_PROMPT;

  // Keep the newest message in view.
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [ai.messages.length, ai.pending]);

  function send(text = prompt) {
    if (ai.send(text)) setPrompt("");
    input.current?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scroller} className="editor-scroll min-h-0 flex-1 overflow-y-auto px-5 py-5" aria-live="polite">
        {ai.messages.length === 0 && !ai.pending ? (
          <Welcome disabled={!ai.ready} onPick={(text) => send(text)} />
        ) : (
          <div className="space-y-6">
            {ai.messages.map((message) => (
              <Message
                key={message.id}
                message={message}
                canUndo={ai.canUndo(message)}
                onUndo={() => ai.undo(message)}
                onRetry={message.error ? () => ai.retry(message) : undefined}
              />
            ))}
            {ai.pending && <AiStudioCard job={ai.pending} />}
          </div>
        )}
      </div>

      <form
        className="shrink-0 border-t bg-background px-4 pt-3 pb-4"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <div className="rounded-xl border border-input bg-background transition-[border-color,box-shadow] focus-within:border-brand/50 focus-within:ring-3 focus-within:ring-brand/12">
          <label htmlFor="ai-chat-input" className="sr-only">
            Message the assistant
          </label>
          <textarea
            ref={input}
            id="ai-chat-input"
            value={prompt}
            maxLength={MAX_PROMPT}
            rows={2}
            disabled={!ai.ready}
            onChange={(event) => setPrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send();
              }
            }}
            placeholder={
              target
                ? `Describe a change for ${target.name}…`
                : ai.messages.length
                  ? "Ask for a change, e.g. “a bit darker”"
                  : "Ask for any change to the product or scene…"
            }
            className="block max-h-40 min-h-[3.75rem] w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-sm leading-relaxed outline-none [field-sizing:content] placeholder:text-[#8b8b94] disabled:opacity-60"
          />
          <div className="flex items-center justify-between gap-2 px-2 pb-2">
            <AiTargetPicker disabled={!!ai.pending} />
            <button
              type="submit"
              disabled={!canSend}
              aria-label="Send"
              className="ml-auto flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground outline-none transition-colors hover:bg-[#2a2a2e] focus-visible:ring-2 focus-visible:ring-brand disabled:bg-secondary disabled:text-[#a1a1a8]"
            >
              {ai.pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
          <span>{ai.remaining !== null ? `${ai.remaining} requests left this month` : "Shift + Enter for a new line"}</span>
          {ai.messages.length > 0 && !ai.pending && (
            <Tooltip content="Start a new conversation. Applied materials stay.">
              <button type="button" onClick={ai.clear} className="flex items-center gap-1 rounded px-1 transition-colors hover:text-foreground">
                <SquarePen className="size-3" aria-hidden /> New chat
              </button>
            </Tooltip>
          )}
        </div>
      </form>
    </div>
  );
}

function Welcome({ disabled, onPick }: { disabled: boolean; onPick: (text: string) => void }) {
  const seconds = Math.round(estimateWaitMs() / 1000);
  return (
    <div className="pt-1">
      <h3 className="text-[0.9375rem] font-semibold tracking-[-0.01em]">What should we change?</h3>
      <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-muted-foreground">
        Describe it in plain words. The assistant can change materials, reflections, background, shadow, lights, camera,
        size and which parts show. Most changes take about {seconds} seconds, and each one can be undone.
      </p>
      <ul className="mt-5 space-y-1.5">
        {SUGGESTIONS.map((text) => (
          <li key={text}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(text)}
              className="w-full rounded-lg border px-3 py-2.5 text-left text-[0.8125rem] leading-snug text-[#3a3a40] outline-none transition-colors hover:border-[#cfcfd4] hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
            >
              {text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Message({
  message,
  canUndo,
  onUndo,
  onRetry,
}: {
  message: ChatMessage;
  canUndo: boolean;
  onUndo: () => void;
  onRetry?: () => void;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-xl rounded-br-sm bg-secondary px-3.5 py-2 text-[0.8125rem] leading-relaxed whitespace-pre-wrap">
          {message.text}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className={cn("text-[0.8125rem] leading-relaxed text-[#2a2a30]", message.error && "text-destructive")}>{message.text}</p>

      {message.changes && message.changes.length > 0 && (
        <ul className={cn("divide-y rounded-lg border", message.undone && "opacity-50")}>
          {message.changes.map((change) => (
            <li key={change.key} className="flex items-center gap-3 px-3 py-2.5">
              <MaterialBall
                color={change.override.baseColor ?? "#cccccc"}
                roughness={change.override.roughness ?? 0.5}
                metalness={change.override.metalness ?? 0}
                className="size-6"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8125rem] font-medium">{change.name}</span>
                {change.note && <span className="block truncate text-xs text-muted-foreground">{change.note}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {message.beforeImage && <BeforeAfter before={message.beforeImage} after={message.afterImage} dimmed={message.undone} />}
      {!message.undone && (message.environment || (message.sceneLabels?.length ?? 0) > 0) && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Other changes">
          {message.environment && (
            <li className="rounded-md bg-secondary px-2 py-1 text-xs text-[#3a3a40]">Reflections: {message.environment.preset}</li>
          )}
          {message.sceneLabels?.map((label) => (
            <li key={label} className="rounded-md bg-secondary px-2 py-1 text-xs text-[#3a3a40]">
              {label}
            </li>
          ))}
        </ul>
      )}
      {message.warnings?.map((warning) => (
        <p key={warning} className="rounded-md bg-warning-soft px-3 py-2 text-xs text-[#6b4a00]">
          {warning}
        </p>
      ))}

      {(canUndo || message.undone || onRetry || message.durationMs) && (
        <div className="flex items-center gap-2">
          {canUndo && (
            <button type="button" onClick={onUndo} className="flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors hover:bg-muted">
              <Undo2 className="size-3.5" aria-hidden /> Undo
            </button>
          )}
          {onRetry && (
            <button type="button" onClick={onRetry} className="flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors hover:bg-muted">
              <RotateCcw className="size-3.5" aria-hidden /> Try again
            </button>
          )}
          <span className="text-xs text-muted-foreground">
            {message.undone ? "Undone" : message.durationMs ? `Applied in ${Math.max(1, Math.round(message.durationMs / 1000))}s` : ""}
          </span>
        </div>
      )}
    </div>
  );
}
