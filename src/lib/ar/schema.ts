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

/** Value for model-viewer's `ar-modes` attribute, in priority order. */
export function arModes(config: ArConfig): string {
  return [config.webxr && "webxr", config.sceneViewer && "scene-viewer", config.quickLook && "quick-look"].filter(Boolean).join(" ");
}
