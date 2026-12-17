import type { DocumentStore } from "./store";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error";

export const AUTOSAVE_DELAY_MS = 800;

interface AutosaveOptions<T> {
  store: DocumentStore<T>;
  save: (config: T) => Promise<unknown>;
  onStatus: (status: SaveStatus, error?: unknown) => void;
  delayMs?: number;
}

export interface Autosaver {
  /** Saves immediately if there is anything unsaved; resolves when done. */
  flush: () => Promise<void>;
  /** Stops watching the store. Does not save. */
  dispose: () => void;
}

/**
 * Debounced autosave. Edits made while a save is in flight are never lost:
 * the saved revision only advances to what was actually sent, and a follow-up
 * save is scheduled if the store moved on. Saves never overlap.
 */
export function createAutosaver<T>({ store, save, onStatus, delayMs = AUTOSAVE_DELAY_MS }: AutosaveOptions<T>): Autosaver {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | undefined;
  let disposed = false;

  const isDirty = () => store.getState().revision !== store.getState().savedRevision;

  async function run(): Promise<void> {
    if (disposed || !isDirty()) return;
    if (inFlight) return inFlight.then(run);

    const { revision, config } = store.getState();
    onStatus("saving");

    inFlight = (async () => {
      try {
        await save(config);
        store.getState().markSaved(revision);
        onStatus(isDirty() ? "unsaved" : "saved");
      } catch (error) {
        onStatus("error", error);
        throw error;
      } finally {
        inFlight = undefined;
      }
    })();

    await inFlight;
    // More edits arrived during the save: persist them too.
    if (isDirty() && !disposed) schedule();
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => void run().catch(() => undefined), delayMs);
  }

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.revision === previous.revision) return;
    if (isDirty()) {
      onStatus(inFlight ? "saving" : "unsaved");
      schedule();
    } else if (!inFlight) {
      // e.g. undo back to the last saved revision is still a change; nothing else to do
      onStatus("saved");
    }
  });

  return {
    async flush() {
      clearTimeout(timer);
      await run();
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      unsubscribe();
    },
  };
}
