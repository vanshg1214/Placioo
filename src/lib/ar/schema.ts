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
  /** Android Chrome in-browser AR. */
  webxr: z.boolean().catch(true),
  /** Android's Google Scene Viewer app (works on more phones than WebXR). */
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
  return config.webxr || config.sceneViewer || config.quickLook ? config : { ...config, webxr: true, sceneViewer: true, quickLook: true };
}

/**
 * Value for model-viewer's `ar-modes` attribute, in priority order.
 *
 * Scene Viewer goes first on Android because it holds products steadier:
 * model-viewer's WebXR mode never creates an AR anchor, so the product slides
 * whenever the phone corrects its map of the room, most visibly when it's big.
 * `sceneViewerWorks: false` is for files Scene Viewer can't open.
 */
export function arModes(config: ArConfig, sceneViewerWorks = true): string {
  const webxr = config.webxr && "webxr";
  const sceneViewer = config.sceneViewer && "scene-viewer";
  return [...(sceneViewerWorks ? [sceneViewer, webxr] : [webxr, sceneViewer]), config.quickLook && "quick-look"].filter(Boolean).join(" ");
}
