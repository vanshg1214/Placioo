/**
 * Built into public/ar-runtime.js (scripts/build-ar-runtime.mjs) for embed.js,
 * so AR buttons on a brand's own website open Google's AR viewer
 * (model-viewer's AR) in one tap on Android, like our own product pages do.
 * embed.js loads it only on Android phones that can run AR.
 *
 * AR has to start in the tap itself, and model-viewer needs the product loaded
 * before it can, so each product gets a hidden viewer ahead of the tap.
 */
import "./xr-fix-first";
import "@google/model-viewer";

import { addFloorScan } from "@/lib/ar/floor-scan";

interface Viewer extends HTMLElement {
  canActivateAR: boolean;
  activateAR(): Promise<void>;
}

export interface PrepareOptions {
  modelUrl: string;
  placement: "floor" | "wall";
  scale: "fixed" | "auto";
}

const viewers = new Map<string, Viewer>();
const onFail = new WeakMap<Viewer, () => void>();
// Full size but invisible and behind the page: model-viewer doesn't draw a tiny viewer, even in AR.
const HIDDEN = "position:fixed;left:0;top:0;width:100%;height:100%;opacity:0;pointer-events:none;z-index:-1";
const SHOWN = "position:fixed;inset:0;width:100%;height:100%;z-index:2147483647";

/** Loads the product into a hidden viewer, ready for a tap. */
function prepare({ modelUrl, placement, scale }: PrepareOptions): void {
  if (viewers.has(modelUrl) || !/^https:\/\//.test(modelUrl)) return;
  const viewer = document.createElement("model-viewer") as Viewer;
  const attributes: Record<string, string> = {
    src: modelUrl,
    ar: "",
    "ar-modes": "webxr",
    "ar-placement": placement === "wall" ? "wall" : "floor",
    "ar-scale": scale === "auto" ? "auto" : "fixed",
    loading: "eager",
    "environment-image": "neutral",
    "shadow-intensity": "1",
    "aria-hidden": "true",
  };
  for (const [name, value] of Object.entries(attributes)) viewer.setAttribute(name, value);
  viewer.style.cssText = HIDDEN;
  // While AR is open the viewer's own controls (close, hints) cover the screen.
  viewer.addEventListener("ar-status", (event) => {
    const status = (event as CustomEvent<{ status: string }>).detail.status;
    viewer.style.cssText = status === "session-started" ? SHOWN : HIDDEN;
    if (status === "failed") onFail.get(viewer)?.();
  });
  addFloorScan(viewer, placement === "wall" ? "wall" : "floor");
  document.body.appendChild(viewer);
  viewers.set(modelUrl, viewer);
}

/** Starts AR for a prepared product. False when it can't start yet: open the product page instead. */
function launch(modelUrl: string, fail?: () => void): boolean {
  const viewer = viewers.get(modelUrl);
  if (!viewer?.canActivateAR) return false;
  if (fail) onFail.set(viewer, fail);
  else onFail.delete(viewer);
  void viewer.activateAR();
  return true;
}

declare global {
  interface Window {
    PlaciooAR?: { version: 2; prepare: typeof prepare; launch: typeof launch };
  }
}

window.PlaciooAR ??= { version: 2, prepare, launch };
window.dispatchEvent(new Event("placioo:ar-ready"));
