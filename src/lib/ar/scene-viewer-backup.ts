/**
 * Google Scene Viewer first, AR inside Chrome as the backup.
 *
 * Scene Viewer gives the steadiest floor placement and Google's own prompts,
 * but on some phones it crashes as soon as it opens (a Google bug, see
 * sceneViewerIntent). A page can't see the crash, only that the phone came
 * straight back to it. When that happens we remember it for this phone (this
 * browser), and from then on its AR button opens AR inside Chrome instead.
 *
 * Mirrored in public/embed.js for brands' websites; keep the two in step.
 */

const KEY = "placioo:scene-viewer-failed";

/** Back on the page this soon after Scene Viewer opened: it crashed (nobody looks at a product for under 4 s). */
export const CRASH_MS = 4000;

/** How long to watch for a quick return after the tap. */
const WATCH_MS = 60_000;

interface Env {
  storage: Pick<Storage, "getItem" | "setItem">;
  doc: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
  navigate: (url: string) => void;
  now: () => number;
}

function browserEnv(): Env | null {
  if (typeof window === "undefined") return null;
  return { storage: window.localStorage, doc: document, navigate: (url) => (window.location.href = url), now: Date.now };
}

/** True once Scene Viewer has failed on this phone: use AR inside Chrome. */
export function sceneViewerFailedHere(env: Env | null = browserEnv()): boolean {
  try {
    return env?.storage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function markSceneViewerFailed(env: Env | null = browserEnv()): void {
  try {
    env?.storage.setItem(KEY, "1");
  } catch {
    // Private browsing without storage: the backup is offered again next time, that's all.
  }
}

/**
 * Opens Scene Viewer. `onFailed` runs if the phone comes straight back (a crash);
 * by then this phone is marked, so the next tap opens AR inside Chrome.
 */
export function openSceneViewer(url: string, onFailed: () => void, env: Env | null = browserEnv()): void {
  if (!env) return;
  const { doc, now } = env;
  const tapped = now();
  let left = 0;
  const stop = () => doc.removeEventListener("visibilitychange", onChange);
  function onChange() {
    if (doc.visibilityState === "hidden") {
      left = now();
      return;
    }
    stop();
    if (left && now() - left < CRASH_MS) {
      markSceneViewerFailed(env);
      onFailed();
    }
  }
  doc.addEventListener("visibilitychange", onChange);
  setTimeout(() => {
    if (now() - tapped >= WATCH_MS) stop();
  }, WATCH_MS);
  env.navigate(url);
}

/** The product page says Scene Viewer couldn't open (no ARCore): remember it. */
export function noteSceneViewerFallback(search: string, env: Env | null = browserEnv()): void {
  if (new URLSearchParams(search).get("ar") === "browser") markSceneViewerFailed(env);
}
