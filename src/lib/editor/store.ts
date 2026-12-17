import { createStore, type StoreApi } from "zustand/vanilla";

import type { EditorConfig } from "./schema";

const HISTORY_LIMIT = 100;
/** Edits with the same key within this window merge into one undo step (slider drags, typing). */
const COALESCE_WINDOW_MS = 900;

export interface UpdateOptions {
  /** Same key + short interval => one undo step instead of one per tick. */
  coalesce?: string;
  /** Skip history entirely (e.g. restoring saved state). */
  history?: boolean;
}

/**
 * Undo/redo state for ANY JSON-like document (an editor look, a catalog…).
 * The 3D editor and the catalog builder share this one implementation.
 */
export interface DocumentState<T> {
  config: T;
  past: T[];
  future: T[];
  /** Increments on every change; autosave compares it with `savedRevision`. */
  revision: number;
  savedRevision: number;
  coalesceKey: string | null;
  coalescedAt: number;

  /** Applies a mutation to a copy of the config. */
  update: (mutate: (draft: T) => void, options?: UpdateOptions) => void;
  /** Replaces the whole config as one undoable step (e.g. applying a preset). */
  replace: (config: T) => void;
  undo: () => void;
  redo: () => void;
  markSaved: (revision: number) => void;
}

export type DocumentStore<T> = StoreApi<DocumentState<T>>;

export type EditorState = DocumentState<EditorConfig>;
export type EditorStore = DocumentStore<EditorConfig>;

/**
 * One store per open editor. Pure and framework-free so history behaviour is
 * unit-tested without React. `now` is injectable for deterministic tests.
 */
export function createDocumentStore<T>(initial: T, now: () => number = Date.now): DocumentStore<T> {
  return createStore<DocumentState<T>>()((set, get) => {
    function commit(next: T, options: UpdateOptions = {}) {
      const state = get();
      const { coalesce, history = true } = options;
      const time = now();

      const merge =
        history &&
        coalesce !== undefined &&
        state.coalesceKey === coalesce &&
        time - state.coalescedAt < COALESCE_WINDOW_MS &&
        state.past.length > 0;

      set({
        config: next,
        // A merged edit keeps the state from BEFORE the first tick of the burst.
        past: !history || merge ? state.past : [...state.past, state.config].slice(-HISTORY_LIMIT),
        future: history ? [] : state.future,
        revision: state.revision + 1,
        coalesceKey: history ? (coalesce ?? null) : state.coalesceKey,
        coalescedAt: history && coalesce !== undefined ? time : state.coalescedAt,
      });
    }

    return {
      config: initial,
      past: [],
      future: [],
      revision: 0,
      savedRevision: 0,
      coalesceKey: null,
      coalescedAt: 0,

      update(mutate, options) {
        const draft = structuredClone(get().config);
        mutate(draft);
        commit(draft, options);
      },

      replace(config) {
        commit(structuredClone(config));
      },

      undo() {
        const { past, future, config, revision } = get();
        if (past.length === 0) return;
        set({
          config: past[past.length - 1],
          past: past.slice(0, -1),
          future: [config, ...future],
          revision: revision + 1,
          coalesceKey: null,
        });
      },

      redo() {
        const { past, future, config, revision } = get();
        if (future.length === 0) return;
        set({
          config: future[0],
          past: [...past, config],
          future: future.slice(1),
          revision: revision + 1,
          coalesceKey: null,
        });
      },

      markSaved(revision) {
        set({ savedRevision: revision });
      },
    };
  });
}

export const createEditorStore = (initial: EditorConfig, now?: () => number): EditorStore =>
  createDocumentStore<EditorConfig>(initial, now);
