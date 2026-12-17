import { z } from "zod";

import { CAMERA_VIEWS, groundedPosition, scaleForLargestDimension, type Bounds, type CameraView } from "@/lib/editor/geometry";
import {
  BACKGROUND_MODES,
  LIGHT_TYPES,
  TONE_MAPPINGS,
  type BackgroundMode,
  type EditorConfig,
  type Light,
  type LightType,
  type ToneMappingName,
  type Vec3,
} from "@/lib/editor/schema";

/**
 * Everything the assistant can do in the editor besides materials: reflections,
 * background, shadow, exposure, lights, camera, size and placement, grid and
 * part visibility. Shared by the browser (builds the state, applies the answer)
 * and the server (validates, asks the model). No SDK import here.
 */

const VIEW_IDS = CAMERA_VIEWS.map((view) => view.id) as [CameraView, ...CameraView[]];
const finite = z.number().finite();
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

// --- What the editor tells the assistant --------------------------------------------

export const aiSceneStateSchema = z.object({
  environmentRotation: finite,
  background: z.object({ mode: z.enum(BACKGROUND_MODES), color: hexColor }),
  shadows: z.object({ enabled: z.boolean(), opacity: finite, softness: finite }),
  exposure: finite,
  toneMapping: z.enum(TONE_MAPPINGS),
  grid: z.boolean(),
  lights: z
    .array(
      z.object({
        type: z.enum(LIGHT_TYPES),
        name: z.string().max(40),
        enabled: z.boolean(),
        color: hexColor,
        intensity: finite,
        position: z.tuple([finite, finite, finite]).nullable(),
        castShadow: z.boolean().nullable(),
        groundColor: hexColor.nullable(),
      }),
    )
    .max(8),
  fieldOfView: finite,
  /** Real-world size in centimetres [width, height, depth]; null until the model has loaded. */
  sizeCm: z.tuple([finite, finite, finite]).nullable(),
  rotationDeg: z.tuple([finite, finite, finite]),
  hidden: z.array(z.string().max(200)).max(64),
});
export type AiSceneState = z.infer<typeof aiSceneStateSchema>;

/** Reads the parts of the editor the assistant may change. */
export function describeScene(config: EditorConfig, sizeMetres: Vec3 | null): AiSceneState {
  return {
    environmentRotation: config.environment.rotation,
    background: { ...config.background },
    shadows: { enabled: config.shadows.enabled, opacity: config.shadows.opacity, softness: config.shadows.blur },
    exposure: config.render.exposure,
    toneMapping: config.render.toneMapping,
    grid: config.view.grid,
    lights: config.lights.map((light) => ({
      type: light.type,
      name: light.name,
      enabled: light.enabled,
      color: light.color,
      intensity: light.intensity,
      position: "position" in light ? light.position : null,
      castShadow: light.type === "directional" ? light.castShadow : null,
      groundColor: light.type === "hemisphere" ? light.groundColor : null,
    })),
    fieldOfView: config.camera.fov,
    sizeCm: sizeMetres ? (sizeMetres.map((v) => Math.round(v * 1000) / 10) as Vec3) : null,
    rotationDeg: config.transform.rotation,
    hidden: Object.entries(config.materials)
      .filter(([, override]) => override.visible === false)
      .map(([key]) => key),
  };
}

// --- What the assistant may answer (structured output) ------------------------------

/**
 * Editor actions the assistant can take. The answer is a short list of
 * {action, value} pairs: a nested object with every setting would make the
 * structured-output grammar too large for the API, and a flat list is also
 * easier for the model to get right. Values are parsed and checked here.
 */
export const AI_SCENE_ACTIONS = [
  "reflection_rotation",
  "background",
  "shadow",
  "exposure",
  "color_style",
  "grid",
  "lights",
  "camera_view",
  "lens",
  "size",
  "rotation",
  "place_on_floor",
  "hide_part",
  "show_part",
] as const;
export type AiSceneAction = (typeof AI_SCENE_ACTIONS)[number];

export const aiSceneOutputSchema = z.array(
  z.object({
    action: z.enum(AI_SCENE_ACTIONS),
    value: z.string().describe("The setting, written as the action's description in the instructions says."),
  }),
);
export type AiSceneActions = z.infer<typeof aiSceneOutputSchema>;

/** The parsed form of the actions, before range checks. */
export interface AiSceneOutput {
  environmentRotation: number | null;
  background: { mode: BackgroundMode; color: string } | null;
  shadows: { enabled: boolean; opacity: number; softness: number } | null;
  exposure: number | null;
  toneMapping: ToneMappingName | null;
  grid: boolean | null;
  lights: Array<{
    type: LightType;
    name: string;
    enabled: boolean;
    color: string;
    intensity: number;
    position: { x: number; y: number; z: number };
    castShadow: boolean;
    groundColor: string;
  }> | null;
  cameraView: CameraView | null;
  fieldOfView: number | null;
  longestSideCm: number | null;
  rotationDeg: { x: number; y: number; z: number } | null;
  placeOnFloor: boolean;
  visibility: Array<{ key: string; visible: boolean }>;
}

const numbers = (value: string) => (value.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number).filter(Number.isFinite);
const firstNumber = (value: string) => numbers(value)[0] ?? null;

/** Lenient: a light the model describes loosely still becomes a light, with defaults. */
const lightInputSchema = z.object({
  type: z.enum(LIGHT_TYPES),
  name: z.string().catch("Light"),
  enabled: z.boolean().catch(true),
  color: z.string().catch("#ffffff"),
  intensity: z.number().finite().catch(1),
  position: z.array(z.number().finite()).catch([3, 5, 4]),
  castShadow: z.boolean().catch(false),
  groundColor: z.string().catch("#8a8a8a"),
});

function parseLights(value: string): AiSceneOutput["lights"] {
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;
  return raw.flatMap((item) => {
    const light = lightInputSchema.safeParse(item);
    if (!light.success) return [];
    const [x = 3, y = 5, z = 4] = light.data.position;
    return [{ ...light.data, position: { x, y, z } }];
  });
}

/** Turns the action list into settings. Unreadable values are skipped; the last action of a kind wins. */
export function parseSceneActions(actions: AiSceneActions | null | undefined): AiSceneOutput | null {
  if (!actions?.length) return null;
  const out: AiSceneOutput = {
    environmentRotation: null,
    background: null,
    shadows: null,
    exposure: null,
    toneMapping: null,
    grid: null,
    lights: null,
    cameraView: null,
    fieldOfView: null,
    longestSideCm: null,
    rotationDeg: null,
    placeOnFloor: false,
    visibility: [],
  };
  const views = new Set<string>(VIEW_IDS);
  const word = (value: string) => value.trim().toLowerCase();

  for (const { action, value } of actions.slice(0, 32)) {
    const v = word(value);
    switch (action) {
      case "reflection_rotation":
        out.environmentRotation = firstNumber(v);
        break;
      case "background":
        if (v === "transparent" || v === "clear") out.background = { mode: "transparent", color: "" };
        else if (v === "environment" || v === "scenery") out.background = { mode: "environment", color: "" };
        else if (/^#[0-9a-f]{6}$/.test(v)) out.background = { mode: "color", color: v };
        break;
      case "shadow": {
        if (v === "off" || v === "none") out.shadows = { enabled: false, opacity: 0.5, softness: 2.5 };
        else {
          const [opacity, softness] = numbers(v);
          if (opacity !== undefined) out.shadows = { enabled: true, opacity, softness: softness ?? 2.5 };
        }
        break;
      }
      case "exposure":
        out.exposure = firstNumber(v);
        break;
      case "color_style":
        if ((TONE_MAPPINGS as readonly string[]).includes(v)) out.toneMapping = v as ToneMappingName;
        break;
      case "grid":
        if (v === "on" || v === "off") out.grid = v === "on";
        break;
      case "lights":
        out.lights = parseLights(value) ?? out.lights;
        break;
      case "camera_view": {
        const id = v === "3/4" || v === "three quarter" ? "three-quarter" : v;
        if (views.has(id)) out.cameraView = id as CameraView;
        break;
      }
      case "lens":
        out.fieldOfView = firstNumber(v);
        break;
      case "size":
        out.longestSideCm = firstNumber(v);
        break;
      case "rotation": {
        const [x, y, z] = numbers(v);
        if (x !== undefined && y !== undefined && z !== undefined) out.rotationDeg = { x, y, z };
        break;
      }
      case "place_on_floor":
        out.placeOnFloor = v !== "no" && v !== "false";
        break;
      case "hide_part":
      case "show_part":
        out.visibility.push({ key: value.trim(), visible: action === "show_part" });
        break;
    }
  }
  return out;
}

// --- Safe, applied form -----------------------------------------------------------------

export interface AiSceneChanges {
  environmentRotation?: number;
  background?: { mode: BackgroundMode; color?: string };
  shadows?: { enabled: boolean; opacity: number; blur: number };
  exposure?: number;
  toneMapping?: ToneMappingName;
  grid?: boolean;
  lights?: Light[];
  cameraView?: CameraView;
  fieldOfView?: number;
  longestSideCm?: number;
  rotationDeg?: Vec3;
  placeOnFloor?: boolean;
  visibility?: Array<{ key: string; visible: boolean }>;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const isHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);
const wrapDegrees = (value: number) => ((((value + 180) % 360) + 360) % 360) - 180;

const LIGHT_MAX: Record<LightType, number> = { ambient: 5, hemisphere: 5, directional: 10, point: 200 };

let lightCounter = 0;
const lightId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `ai-light-${Date.now()}-${lightCounter++}`;

/** Drops anything out of range or unknown; returns null when nothing would change. */
export function sanitizeAiScene(output: AiSceneOutput | null, materialKeys: ReadonlySet<string>): AiSceneChanges | null {
  if (!output) return null;
  const changes: AiSceneChanges = {};

  if (output.environmentRotation !== null && Number.isFinite(output.environmentRotation)) {
    changes.environmentRotation = Math.round(wrapDegrees(output.environmentRotation));
  }
  if (output.background) {
    changes.background = {
      mode: output.background.mode,
      color: isHex(output.background.color) ? output.background.color.toLowerCase() : undefined,
    };
  }
  if (output.shadows) {
    changes.shadows = {
      enabled: output.shadows.enabled,
      opacity: clamp(output.shadows.opacity, 0, 1),
      blur: clamp(output.shadows.softness, 0, 8),
    };
  }
  if (output.exposure !== null) changes.exposure = clamp(output.exposure, 0.2, 3);
  if (output.toneMapping !== null) changes.toneMapping = output.toneMapping;
  if (output.grid !== null) changes.grid = output.grid;
  if (output.lights !== null) {
    changes.lights = output.lights.slice(0, 8).map((item): Light => {
      const base = {
        id: lightId(),
        name: item.name.trim().slice(0, 40) || "Light",
        enabled: item.enabled,
        color: isHex(item.color) ? item.color.toLowerCase() : "#ffffff",
        intensity: clamp(item.intensity, 0, LIGHT_MAX[item.type]),
      };
      const position: Vec3 = [clamp(item.position.x, -50, 50), clamp(item.position.y, -50, 50), clamp(item.position.z, -50, 50)];
      switch (item.type) {
        case "ambient":
          return { ...base, type: "ambient" };
        case "hemisphere":
          return { ...base, type: "hemisphere", groundColor: isHex(item.groundColor) ? item.groundColor.toLowerCase() : "#8a8a8a" };
        case "directional":
          return { ...base, type: "directional", position, castShadow: item.castShadow };
        case "point":
          return { ...base, type: "point", position };
      }
    });
  }
  if (output.cameraView !== null) changes.cameraView = output.cameraView;
  if (output.fieldOfView !== null) changes.fieldOfView = Math.round(clamp(output.fieldOfView, 15, 80));
  if (output.longestSideCm !== null && output.longestSideCm > 0) changes.longestSideCm = clamp(output.longestSideCm, 0.1, 100_000);
  if (output.rotationDeg) {
    changes.rotationDeg = [output.rotationDeg.x, output.rotationDeg.y, output.rotationDeg.z].map((v) =>
      Math.round(wrapDegrees(v)),
    ) as Vec3;
  }
  if (output.placeOnFloor) changes.placeOnFloor = true;
  // The last instruction for a part wins.
  const visibility = output.visibility.filter(
    (item, index, all) => materialKeys.has(item.key) && all.findLastIndex((other) => other.key === item.key) === index,
  );
  if (visibility.length) changes.visibility = visibility;

  return Object.keys(changes).length > 0 ? changes : null;
}

/**
 * Applies scene changes to an editor draft. The camera move is not part of the
 * saved config (it is a viewport command), so the caller performs it afterwards.
 */
export function applyAiScene(draft: EditorConfig, changes: AiSceneChanges, nativeBounds: Bounds | null): void {
  if (changes.environmentRotation !== undefined) draft.environment.rotation = changes.environmentRotation;
  if (changes.background) {
    draft.background.mode = changes.background.mode;
    if (changes.background.color) draft.background.color = changes.background.color;
  }
  if (changes.shadows) draft.shadows = { ...changes.shadows };
  if (changes.exposure !== undefined) draft.render.exposure = changes.exposure;
  if (changes.toneMapping) draft.render.toneMapping = changes.toneMapping;
  if (changes.grid !== undefined) draft.view.grid = changes.grid;
  if (changes.lights) draft.lights = structuredClone(changes.lights);
  if (changes.fieldOfView !== undefined) draft.camera.fov = changes.fieldOfView;
  if (changes.rotationDeg) draft.transform.rotation = [...changes.rotationDeg];
  if (changes.longestSideCm !== undefined && nativeBounds) {
    draft.transform.scale = scaleForLargestDimension(nativeBounds, draft.transform, changes.longestSideCm / 100);
  }
  // Resizing or turning a product moves its base: rest it on the floor again.
  if (nativeBounds && (changes.placeOnFloor || changes.longestSideCm !== undefined || changes.rotationDeg)) {
    draft.transform.position = groundedPosition(nativeBounds, draft.transform);
  }
  for (const { key, visible } of changes.visibility ?? []) {
    const current = { ...(draft.materials[key] ?? {}) };
    if (visible) delete current.visible;
    else current.visible = false;
    if (Object.keys(current).length > 0) draft.materials[key] = current;
    else delete draft.materials[key];
  }
}

const VIEW_LABEL = Object.fromEntries(CAMERA_VIEWS.map((view) => [view.id, view.label])) as Record<CameraView, string>;
const BACKGROUND_LABEL: Record<BackgroundMode, string> = { color: "colour", transparent: "clear", environment: "scenery" };

/** Short labels for the result card and for the chat history the assistant reads back. */
export function describeSceneChanges(changes: AiSceneChanges | null | undefined, names?: ReadonlyMap<string, string>): string[] {
  if (!changes) return [];
  const labels: string[] = [];
  if (changes.environmentRotation !== undefined) labels.push(`Reflections turned to ${changes.environmentRotation}°`);
  if (changes.background) {
    labels.push(
      changes.background.mode === "color" && changes.background.color
        ? `Background ${changes.background.color.toUpperCase()}`
        : `Background ${BACKGROUND_LABEL[changes.background.mode]}`,
    );
  }
  if (changes.shadows) labels.push(changes.shadows.enabled ? `Shadow ${Math.round(changes.shadows.opacity * 100)}%` : "Shadow off");
  if (changes.exposure !== undefined) labels.push(`Exposure ${changes.exposure.toFixed(2)}`);
  if (changes.toneMapping) labels.push(changes.toneMapping === "aces" ? "Cinematic colour" : changes.toneMapping === "neutral" ? "True colour" : "Raw colour");
  if (changes.grid !== undefined) labels.push(changes.grid ? "Grid on" : "Grid off");
  if (changes.lights) labels.push(changes.lights.length ? `${changes.lights.length} ${changes.lights.length === 1 ? "light" : "lights"}` : "Lights removed");
  if (changes.cameraView) labels.push(`${VIEW_LABEL[changes.cameraView]} camera`);
  if (changes.fieldOfView !== undefined) labels.push(`Lens ${changes.fieldOfView}°`);
  if (changes.longestSideCm !== undefined) labels.push(`Longest side ${Math.round(changes.longestSideCm * 10) / 10} cm`);
  if (changes.rotationDeg) labels.push(`Rotated ${changes.rotationDeg.join("° / ")}°`);
  if (changes.placeOnFloor && changes.longestSideCm === undefined && !changes.rotationDeg) labels.push("Placed on the floor");
  for (const { key, visible } of changes.visibility ?? []) labels.push(`${visible ? "Showing" : "Hid"} ${names?.get(key) ?? key}`);
  return labels;
}
