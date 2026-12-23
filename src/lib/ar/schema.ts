import { z } from "zod";

/**
 * Per-product AR settings. Parsing is forgiving (bad fields fall back to
 * defaults) so stored data can never stop the AR page from opening.
 */

export const AR_SCALE_MODES = ["fixed", "auto"] as const;
export type ArScaleMode = (typeof AR_SCALE_MODES)[number];

export const AR_PLACEMENTS = ["floor", "wall"] as const;
export type ArPlacement = (typeof AR_PLACEMENTS)[number];

export const arConfigSchema = z.object({
  /** `fixed`: true size, no pinch-to-resize. `auto`: customers can resize. */
  scale: z.enum(AR_SCALE_MODES).catch("fixed"),
  /** `floor`: sits on the ground. `wall`: hangs on a vertical surface. */
  placement: z.enum(AR_PLACEMENTS).catch("floor"),
  /** Android phones. (Named after Google's AR app, which was once the only way.) */
  sceneViewer: z.boolean().catch(true),
  /** iPhone and iPad AR Quick Look. */
  quickLook: z.boolean().catch(true),
});

export type ArConfig = z.infer<typeof arConfigSchema>;

export const DEFAULT_AR_CONFIG: ArConfig = arConfigSchema.parse({});

/** Anything stored (or nothing) → a valid config. At least one AR mode is always on. */
export function parseArConfig(input: unknown): ArConfig {
  const parsed = arConfigSchema.safeParse(input);
  if (!parsed.success) return { ...DEFAULT_AR_CONFIG }; // not an object at all (null, a number, an array…)
  const config = parsed.data;
  // Settings saved when AR inside Chrome (WebXR) was an option: Android stays on, through Scene Viewer.
  if ((input as { webxr?: unknown }).webxr === true) config.sceneViewer = true;
  return config.sceneViewer || config.quickLook ? config : { ...config, sceneViewer: true, quickLook: true };
}

/**
 * Value for model-viewer's `ar-modes` attribute, in priority order.
 *
 * Android: Google's AR inside Chrome (WebXR, ARCore underneath), as on
 * modelviewer.dev. No Scene Viewer: since October 2026 Google app updates make
 * it crash on launch on every phone ("Google keeps stopping",
 * google-ar/arcore-android-sdk issues 1795 and 1797, google/model-viewer#5210,
 * even on modelviewer.dev's own example), so falling back to it would only
 * turn "no AR here" into a crash. Add it back once Google has fixed it.
 * The `sceneViewer` setting now means "Android".
 */
export function arModes(config: ArConfig): string {
  return [config.sceneViewer && "webxr", config.quickLook && "quick-look"].filter(Boolean).join(" ");
}
