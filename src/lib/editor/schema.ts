import { z } from "zod";

/**
 * Editor configuration, schema version 1.
 *
 * Two kinds of edits live here (see docs/PLAN.md §1):
 *  - LOOK edits (lights, environment, background, shadows, exposure, camera)
 *    only affect the web viewer. Native AR ignores them: the phone estimates
 *    real-world light itself.
 *  - ASSET edits (transform, material overrides) change the product itself and
 *    are baked into the AR-ready file in Phase 4.
 *
 * Parsing is deliberately forgiving: every field falls back to its default
 * when stored data is missing or invalid, so an old or hand-edited config can
 * never stop the editor from opening.
 */

export const CONFIG_VERSION = 1;

export type Vec3 = [number, number, number];

const vec3 = (fallback: Vec3) =>
  z
    .tuple([z.number().finite(), z.number().finite(), z.number().finite()])
    .catch(fallback);

const num = (min: number, max: number, fallback: number) =>
  z.number().finite().min(min).max(max).catch(fallback);

const hex = (fallback: string) => z.string().regex(/^#[0-9a-fA-F]{6}$/).catch(fallback);

// --- Lights -----------------------------------------------------------------

export const LIGHT_TYPES = ["ambient", "hemisphere", "directional", "point"] as const;
export type LightType = (typeof LIGHT_TYPES)[number];

const lightBase = {
  id: z.string().min(1),
  name: z.string().max(40).catch("Light"),
  enabled: z.boolean().catch(true),
  color: hex("#ffffff"),
};

export const lightSchema = z.discriminatedUnion("type", [
  z.object({ ...lightBase, type: z.literal("ambient"), intensity: num(0, 5, 0.3) }),
  z.object({
    ...lightBase,
    type: z.literal("hemisphere"),
    intensity: num(0, 5, 0.6),
    groundColor: hex("#8a8a8a"),
  }),
  z.object({
    ...lightBase,
    type: z.literal("directional"),
    intensity: num(0, 10, 1.5),
    position: vec3([3, 5, 4]),
    castShadow: z.boolean().catch(true),
  }),
  z.object({
    ...lightBase,
    type: z.literal("point"),
    intensity: num(0, 200, 12),
    position: vec3([1.5, 2, 1.5]),
  }),
]);

export type Light = z.infer<typeof lightSchema>;

/** Drops invalid entries instead of rejecting the whole list. */
const lights = z
  .array(z.unknown())
  .max(8)
  .catch([])
  .transform((items) =>
    items.flatMap((item) => {
      const parsed = lightSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }),
  );

// --- Environment, background, shadows, render --------------------------------

/** "neutral" is built in (no download). The rest are HDRI presets. */
export const ENVIRONMENT_PRESETS = ["neutral", "studio", "city", "sunset", "dawn", "warehouse", "park"] as const;
export type EnvironmentPreset = (typeof ENVIRONMENT_PRESETS)[number];

export const BACKGROUND_MODES = ["color", "transparent", "environment"] as const;
export type BackgroundMode = (typeof BACKGROUND_MODES)[number];

export const TONE_MAPPINGS = ["neutral", "aces", "none"] as const;
export type ToneMappingName = (typeof TONE_MAPPINGS)[number];

const environmentSchema = z
  .object({
    preset: z.enum(ENVIRONMENT_PRESETS).catch("neutral"),
    intensity: num(0, 5, 1),
    /** Degrees around the vertical axis. */
    rotation: num(-180, 180, 0),
  })
  .catch({ preset: "neutral", intensity: 1, rotation: 0 });

const backgroundSchema = z
  .object({
    mode: z.enum(BACKGROUND_MODES).catch("color"),
    color: hex("#eeeeec"),
  })
  .catch({ mode: "color", color: "#eeeeec" });

const shadowsSchema = z
  .object({
    enabled: z.boolean().catch(true),
    opacity: num(0, 1, 0.5),
    blur: num(0, 8, 2.5),
  })
  .catch({ enabled: true, opacity: 0.5, blur: 2.5 });

const renderSchema = z
  .object({
    exposure: num(0.1, 4, 1),
    toneMapping: z.enum(TONE_MAPPINGS).catch("neutral"),
  })
  .catch({ exposure: 1, toneMapping: "neutral" });

/** Everything a lighting preset captures. Model-independent, so it can be reused across products. */
export const lookSchema = z.object({
  lights,
  environment: environmentSchema,
  background: backgroundSchema,
  shadows: shadowsSchema,
  render: renderSchema,
});

export type Look = z.infer<typeof lookSchema>;

// --- Asset edits ------------------------------------------------------------

export const materialOverrideSchema = z.object({
  baseColor: hex("#ffffff").optional(),
  roughness: num(0, 1, 1).optional(),
  metalness: num(0, 1, 0).optional(),
  emissive: hex("#000000").optional(),
  emissiveIntensity: num(0, 10, 1).optional(),
  opacity: num(0, 1, 1).optional(),
  visible: z.boolean().optional(),
});

export type MaterialOverride = z.infer<typeof materialOverrideSchema>;
export type MaterialProp = keyof MaterialOverride;

const materialsSchema = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((entries) => {
    const result: Record<string, MaterialOverride> = {};
    for (const [key, value] of Object.entries(entries)) {
      const parsed = materialOverrideSchema.safeParse(value);
      if (parsed.success && Object.keys(parsed.data).length > 0) result[key] = parsed.data;
    }
    return result;
  });

const transformSchema = z
  .object({
    /** Metres, relative to the model's original origin. */
    position: vec3([0, 0, 0]),
    /** Euler angles in degrees. */
    rotation: vec3([0, 0, 0]),
    /** Uniform scale multiplier. Non-uniform scaling distorts products, so it isn't offered. */
    scale: num(0.0001, 10_000, 1),
  })
  .catch({ position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 });

const cameraSchema = z
  .object({
    fov: num(10, 90, 40),
    /** `null` = frame the model automatically. */
    position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).nullable().catch(null),
    target: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).nullable().catch(null),
  })
  .catch({ fov: 40, position: null, target: null });

export const editorConfigSchema = lookSchema.extend({
  version: z.literal(CONFIG_VERSION).catch(CONFIG_VERSION),
  transform: transformSchema,
  materials: materialsSchema,
  camera: cameraSchema,
  /** Editor-only helper; not part of the product's look. */
  view: z.object({ grid: z.boolean().catch(false) }).catch({ grid: false }),
});

export type EditorConfig = z.infer<typeof editorConfigSchema>;
export type TransformConfig = EditorConfig["transform"];
export type CameraConfig = EditorConfig["camera"];

/** The light every new product starts with, so a model is never shown in the dark. */
function defaultKeyLight(): Light {
  return {
    id: crypto.randomUUID(),
    type: "directional",
    name: "Key light",
    enabled: true,
    color: "#ffffff",
    intensity: 1.5,
    position: [3, 5, 4],
    castShadow: true,
  };
}

/** A fresh config for a product that has never been edited. */
export function createDefaultConfig(): EditorConfig {
  return { ...editorConfigSchema.parse({}), lights: [defaultKeyLight()] };
}

/**
 * Turns anything stored (or nothing) into a valid config. Never throws.
 * Missing or invalid fields fall back to defaults individually.
 */
export function parseEditorConfig(input: unknown): EditorConfig {
  if (typeof input !== "object" || input === null) return createDefaultConfig();
  const parsed = editorConfigSchema.safeParse(input);
  return parsed.success ? parsed.data : createDefaultConfig();
}

export function parseLook(input: unknown): Look {
  if (typeof input !== "object" || input === null) return lookOf(createDefaultConfig());
  const parsed = lookSchema.safeParse(input);
  return parsed.success ? parsed.data : lookOf(createDefaultConfig());
}

/** Extracts the preset-able part of a config. */
export function lookOf(config: EditorConfig): Look {
  return {
    lights: config.lights,
    environment: config.environment,
    background: config.background,
    shadows: config.shadows,
    render: config.render,
  };
}

export { defaultKeyLight };
