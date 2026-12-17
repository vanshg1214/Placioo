"use client";

import { createContext, useContext } from "react";
import { useStore } from "zustand";

import type { SceneBridge, SceneBridgeState } from "@/lib/editor/bridge";
import type { EditorState, EditorStore } from "@/lib/editor/store";

interface EditorContextValue {
  store: EditorStore;
  bridge: SceneBridge;
  productId: string;
  projectId: string;
  /** Product name, used as context for AI requests. */
  productName?: string;
}

const EditorContext = createContext<EditorContextValue | null>(null);

export const EditorProvider = EditorContext.Provider;

function useEditorContext(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error("Editor hooks must be used inside <EditorProvider>.");
  return value;
}

/** Subscribe to a slice of the editor's saved state. */
export function useEditor<T>(selector: (state: EditorState) => T): T {
  return useStore(useEditorContext().store, selector);
}

/** Subscribe to a slice of the live scene (materials, bounds). */
export function useScene<T>(selector: (state: SceneBridgeState) => T): T {
  return useStore(useEditorContext().bridge, selector);
}

/** Stable handles for commands; reading them never re-renders. */
export function useEditorApi() {
  const { store, bridge, productId, projectId, productName } = useEditorContext();
  return {
    store,
    bridge,
    productId,
    projectId,
    productName,
    update: store.getState().update,
    replace: store.getState().replace,
    undo: store.getState().undo,
    redo: store.getState().redo,
  };
}
