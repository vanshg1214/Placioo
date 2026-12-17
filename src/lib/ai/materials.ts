import { z } from "zod";

import type { Bounds } from "@/lib/editor/geometry";
import { pruneOverride, type MaterialSnapshot } from "@/lib/editor/materials";
import {
  ENVIRONMENT_PRESETS,
  materialOverrideSchema,
  type EditorConfig,
  type EnvironmentPreset,
  type MaterialOverride,
} from "@/lib/editor/schema";
import {
  aiSceneOutputSchema,
  aiSceneStateSchema,
  applyAiScene,
  parseSceneActions,
  sanitizeAiScene,
  type AiSceneChanges,
} from "./editor-actions";

/**
 * AI materials: shared by the editor (builds the request, applies the answer)
 * and the server route (validates the request, asks the model). No SDK import
 * here, so this file is safe in the browser.
 */

export const AI_MATERIALS_FEATURE = "materials";
export const AI_MATERIALS_ENDPOINT = "/api/ai/materials";

/** The viewport screenshot is a JPEG data URL; ~1.5 MB of base64 is far more than a 1024px JPEG needs. */
const MAX_IMAGE_CHARS = 2_000_000;
const MAX_MATERIALS = 64;
export const MAX_HISTORY = 12;

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const unit = z.number().finite().min(0).max(1);

/** What the editor knows about one material slot. */
export const aiMaterialSlotSchema = z.object({
  key: z.string().min(1).max(200),
  name: z.string().max(200),
  /** Names of the meshes that use it (first few), which often say what the part is. */
  parts: z.array(z.string().max(120)).max(12),
  /** Size of the parts it covers, in metres [x, y, z], to tell a handle from a body. */
  size: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  hasTexture: z.boolean(),
  current: z.object({
    baseColor: hexColor,
    roughness: unit,
    metalness: unit,
    emissive: hexColor,
    emissiveIntensity: z.number().finite().min(0).max(10),
    opacity: unit,
  }),
});
export type AiMaterialSlot = z.infer<typeof aiMaterialSlotSchema>;

export const aiMaterialsRequestSchema = z.object({
  projectId: z.string().uuid(),
  productId: z.string().uuid(),
  productName: z.string().max(200).optional(),
  prompt: z.string().trim().min(3, "Describe what you want to change.").max(600, "Keep the request under 600 characters."),
  /** JPEG data URL of the current viewport. */
  image: z
    .string()
    .max(MAX_IMAGE_CHARS, "The screenshot is too large.")
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, "The screenshot must be a JPEG."),
  materials: z.array(aiMaterialSlotSchema).min(1).max(MAX_MATERIALS),
  /** When set, only these slots may change (e.g. "only the selected part"). */
  onlyKeys: z.array(z.string()).max(MAX_MATERIALS).optional(),
  environment: z.object({ preset: z.enum(ENVIRONMENT_PRESETS), intensity: z.number().finite() }),
  /** The rest of the editor: background, lights, camera, size and so on. */
  scene: aiSceneStateSchema.optional(),
  /** Earlier turns of the chat, oldest first, so follow-ups ("a bit darker") make sense. */
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(1200) }))
    .max(MAX_HISTORY)
    .optional(),
});
export type AiMaterialsRequest = z.infer<typeof aiMaterialsRequestSchema>;

/**
 * The shape the model must answer in (structured output). Ranges are not
 * expressible in the output schema, so numbers are clamped in `sanitize`.
 */
export const aiMaterialsOutputSchema = z.object({
  summary: z
    .string()
    .describe("Your chat reply to the user: what you changed and why, or the answer to their question. Two to four sentences."),
  materials: z
    .array(
      z.object({
        key: z.string().describe("The exact key of a material slot from the request."),
        baseColor: z.string().describe("sRGB hex colour, e.g. #c4c5c5."),
        roughness: z.number().describe("0 (mirror) to 1 (fully matte)."),
        metalness: z.number().describe("0 for non-metals, 1 for bare metal."),
        opacity: z.number().describe("1 for solid surfaces."),
        emissive: z.string().describe("Hex glow colour; #000000 for none."),
        emissiveIntensity: z.number().describe("Glow strength; 1 when there is no glow."),
        note: z.string().describe("A few words naming the material, e.g. 'Polished chrome'."),
      }),
    )
    .describe("Only the slots that should change."),
  environment: z
    .object({
      preset: z.enum(ENVIRONMENT_PRESETS),
      intensity: z.number().describe("0.5 to 2; 1 is normal."),
    })
    .nullable()
    .describe("Reflection environment for the web viewer, or null to keep the current one."),
  actions: aiSceneOutputSchema.describe(
    "Editor actions beyond materials and reflections (background, shadow, exposure, lights, camera, size, rotation, visibility). Empty when nothing else changes.",
  ),
  warnings: z.array(z.string()).describe("Short notes on anything that could not be done; empty if none."),
});
export type AiMaterialsOutput = z.infer<typeof aiMaterialsOutputSchema>;

/** One applied change, for the result card. */
export interface AiMaterialChange {
  key: string;
  name: string;
  note: string;
  override: MaterialOverride;
}

/** What the route returns to the editor. */
export interface AiMaterialsResponse {
  summary: string;
  changes: AiMaterialChange[];
  environment: { preset: EnvironmentPreset; intensity: number } | null;
  /** Everything else the assistant changed in the editor. */
  scene: AiSceneChanges | null;
  warnings: string[];
  /** Remaining AI uses this month; null when not metered (local development). */
  remaining: number | null;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const isHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

/**
 * Turns the model's answer into safe overrides: unknown or disallowed slots are
 * dropped, numbers clamped to the editor's ranges, bad colours ignored.
 */
export function sanitizeAiMaterials(
  output: AiMaterialsOutput,
  request: Pick<AiMaterialsRequest, "materials" | "onlyKeys">,
): Omit<AiMaterialsResponse, "remaining"> {
  const slots = new Map(request.materials.map((slot) => [slot.key, slot]));
  const allowed = request.onlyKeys?.length ? new Set(request.onlyKeys) : null;
  const seen = new Set<string>();
  const changes: AiMaterialChange[] = [];

  for (const item of output.materials) {
    const slot = slots.get(item.key);
    if (!slot || seen.has(item.key) || (allowed && !allowed.has(item.key))) continue;
    seen.add(item.key);

    const override = materialOverrideSchema.parse({
      baseColor: isHex(item.baseColor) ? item.baseColor.toLowerCase() : undefined,
      roughness: clamp(item.roughness, 0, 1),
      metalness: clamp(item.metalness, 0, 1),
      opacity: clamp(item.opacity, 0.05, 1),
      emissive: isHex(item.emissive) ? item.emissive.toLowerCase() : undefined,
      emissiveIntensity: clamp(item.emissiveIntensity, 0, 10),
    });
    changes.push({ key: slot.key, name: slot.name, note: item.note.slice(0, 80), override });
  }

  return {
    summary: output.summary.slice(0, 900),
    changes,
    environment: output.environment
      ? { preset: output.environment.preset, intensity: clamp(output.environment.intensity, 0.2, 3) }
      : null,
    scene: sanitizeAiScene(parseSceneActions(output.actions), new Set(slots.keys())),
    warnings: output.warnings.slice(0, 5).map((warning) => warning.slice(0, 240)),
  };
}

/**
 * Applies a suggestion to an editor config draft. Each slot's override replaces
 * the previous one (pruned against the original, so "same as the file" leaves
 * no residue); visibility the user set is kept.
 */
export function applyAiMaterials(
  draft: EditorConfig,
  suggestion: Pick<AiMaterialsResponse, "changes" | "environment"> & { scene?: AiSceneChanges | null },
  originals: ReadonlyMap<string, MaterialSnapshot>,
  nativeBounds: Bounds | null = null,
): void {
  for (const change of suggestion.changes) {
    const original = originals.get(change.key);
    if (!original) continue;
    const visible = draft.materials[change.key]?.visible;
    const next = pruneOverride({ original }, { ...change.override, ...(visible === false ? { visible } : {}) });
    if (Object.keys(next).length > 0) draft.materials[change.key] = next;
    else delete draft.materials[change.key];
  }
  if (suggestion.environment) {
    draft.environment.preset = suggestion.environment.preset;
    draft.environment.intensity = suggestion.environment.intensity;
  }
  if (suggestion.scene) applyAiScene(draft, suggestion.scene, nativeBounds);
}
