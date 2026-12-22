/**
 * Built into public/ar-runtime.js (scripts/build-ar-runtime.mjs) for embed.js,
 * so the AR button on a brand's own website starts our AR in one tap on Android.
 * embed.js loads it only on Android phones that can run it.
 */
import { supportsFloorAr } from "@/lib/ar/floor-session";
import { launchFloorAr } from "@/lib/ar/floor-ui";

declare global {
  interface Window {
    PlaciooAR?: { version: 1; supported: typeof supportsFloorAr; launch: typeof launchFloorAr };
  }
}

window.PlaciooAR ??= { version: 1, supported: supportsFloorAr, launch: launchFloorAr };
