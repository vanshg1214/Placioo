"use client";

import { useStore } from "zustand";

import { chatStoreFor, type ChatMessage } from "@/lib/ai/chat-store";
import { useAiTarget } from "./ai-target";
import { useEditor, useEditorApi, useScene } from "./editor-context";

/** Shortest prompt worth sending. */
export const MIN_PROMPT = 3;
export const MAX_PROMPT = 600;

/**
 * One conversation per product, shared by the floating prompt bar and the
 * assistant panel: whatever is asked in one shows up in the other.
 */
export function useAiChat() {
  const api = useEditorApi();
  const chat = chatStoreFor(api.productId);
  const messages = useStore(chat, (state) => state.messages);
  const pending = useStore(chat, (state) => state.pending);
  const remaining = useStore(chat, (state) => state.remaining);
  const ready = useScene((state) => state.ready);
  const revision = useEditor((state) => state.revision);
  const target = useAiTarget();

  const latestUndoable = [...messages].reverse().find((m) => m.revision !== undefined && !m.undone);

  /** Sends a prompt, limited to the selected part if there is one. Returns false if it couldn't be sent. */
  function send(text: string): boolean {
    if (!ready || pending || text.trim().length < MIN_PROMPT) return false;
    void chat.send(text, {
      bridge: api.bridge,
      editor: api.store,
      projectId: api.projectId,
      productId: api.productId,
      productName: api.productName,
      onlyKey: target?.key,
    });
    return true;
  }

  /** Undo is offered only for the latest applied answer, and only while nothing else has changed since. */
  const canUndo = (message: ChatMessage) => message === latestUndoable && message.revision === revision;

  /** Re-sends the question that led to a failed answer. */
  function retry(message: ChatMessage) {
    const index = messages.indexOf(message);
    const ask = [...messages.slice(0, index)].reverse().find((m) => m.role === "user");
    if (ask) send(ask.text);
  }

  return {
    messages,
    pending,
    remaining,
    ready,
    send,
    canUndo,
    retry,
    undo: (message: ChatMessage) => chat.undo(message.id, { editor: api.store }),
    clear: () => chat.clear(),
  };
}
