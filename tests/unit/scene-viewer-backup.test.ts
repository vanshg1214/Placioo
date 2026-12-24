import { describe, expect, it, vi } from "vitest";

import { CRASH_MS, noteSceneViewerFallback, openSceneViewer, sceneViewerFailedHere } from "@/lib/ar/scene-viewer-backup";
import { sceneViewerIntent } from "@/lib/share/ar-links";

/** A pretend phone browser: storage, page visibility and a clock. */
function phone() {
  const store = new Map<string, string>();
  const listeners = new Set<() => void>();
  let time = 0;
  const doc = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const env = {
    storage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    doc: doc as unknown as Document,
    navigate: vi.fn(),
    now: () => time,
  };
  const show = (state: DocumentVisibilityState, after: number) => {
    time += after;
    doc.visibilityState = state;
    [...listeners].forEach((fn) => fn());
  };
  return { env, show, listeners };
}

describe("Google Scene Viewer with AR inside Chrome as the backup", () => {
  it("opens Scene Viewer, and a phone that comes straight back is remembered", () => {
    const { env, show } = phone();
    const failed = vi.fn();
    openSceneViewer("intent://arvr.google.com/scene-viewer/1.2?x", failed, env);
    expect(env.navigate).toHaveBeenCalledWith("intent://arvr.google.com/scene-viewer/1.2?x");
    show("hidden", 100);
    show("visible", 1500); // crashed after 1.5 s
    expect(failed).toHaveBeenCalledOnce();
    expect(sceneViewerFailedHere(env)).toBe(true);
  });

  it("doesn't blame Scene Viewer when the customer looked at the product for a while", () => {
    const { env, show, listeners } = phone();
    const failed = vi.fn();
    openSceneViewer("intent://arvr.google.com/scene-viewer/1.2?x", failed, env);
    show("hidden", 100);
    show("visible", CRASH_MS + 20_000);
    expect(failed).not.toHaveBeenCalled();
    expect(sceneViewerFailedHere(env)).toBe(false);
    expect(listeners.size).toBe(0); // stops watching
  });

  it("remembers a phone that has no ARCore (it lands on the product page marked ar=browser)", () => {
    const { env } = phone();
    noteSceneViewerFallback("?src=qr", env);
    expect(sceneViewerFailedHere(env)).toBe(false);
    noteSceneViewerFallback("?ar=browser", env);
    expect(sceneViewerFailedHere(env)).toBe(true);
  });

  it("opens Scene Viewer through ARCore, not the crashing Google app, and falls back to the product page", () => {
    const url = sceneViewerIntent({ glbUrl: "https://cdn.example/m.glb", title: "Chair", pageUrl: "https://placioo.app/p/a/chair", scale: "fixed", placement: "floor" });
    expect(url.startsWith("intent://arvr.google.com/scene-viewer/1.2?mode=ar_only")).toBe(true);
    expect(url).toContain("package=com.google.ar.core;");
    expect(url).not.toContain("googlequicksearchbox");
    expect(url).toContain("resizable=false");
    expect(url).toContain(`S.browser_fallback_url=${encodeURIComponent("https://placioo.app/p/a/chair?ar=browser")};end;`);
  });
});
