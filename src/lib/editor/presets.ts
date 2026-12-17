import type { Light, Look } from "./schema";

export interface BuiltinLook {
  id: string;
  name: string;
  description: string;
  look: Look;
}

const light = <T extends Light>(value: T): T => value;

/** Fresh ids per application so applying a preset twice never produces duplicate light ids. */
function withFreshIds(lights: Light[]): Light[] {
  return lights.map((item) => ({ ...item, id: crypto.randomUUID() }));
}

const BASE = {
  background: { mode: "color", color: "#eeeeec" },
  shadows: { enabled: true, opacity: 0.5, blur: 2.5 },
  render: { exposure: 1, toneMapping: "neutral" },
} as const satisfies Pick<Look, "background" | "shadows" | "render">;

/**
 * Starting points for common product looks. Built in code (not the database),
 * so they're always available and never need a migration.
 */
export const BUILTIN_LOOKS: readonly BuiltinLook[] = [
  {
    id: "studio",
    name: "Studio",
    description: "Neutral, even light. Honest colours; the safe default for most products.",
    look: {
      ...BASE,
      environment: { preset: "neutral", intensity: 1, rotation: 0 },
      lights: [
        light({ id: "x", type: "directional", name: "Key light", enabled: true, color: "#ffffff", intensity: 1.5, position: [3, 5, 4], castShadow: true }),
        light({ id: "x", type: "directional", name: "Fill light", enabled: true, color: "#e8eeff", intensity: 0.5, position: [-4, 2, 2], castShadow: false }),
      ],
    },
  },
  {
    id: "soft-daylight",
    name: "Soft daylight",
    description: "Bright, airy window light. Good for furniture and home goods.",
    look: {
      ...BASE,
      background: { mode: "color", color: "#f6f4ef" },
      environment: { preset: "dawn", intensity: 1.2, rotation: 40 },
      shadows: { enabled: true, opacity: 0.35, blur: 4 },
      render: { exposure: 1.05, toneMapping: "neutral" },
      lights: [
        light({ id: "x", type: "hemisphere", name: "Sky", enabled: true, color: "#ffffff", groundColor: "#d8d2c6", intensity: 0.6 }),
        light({ id: "x", type: "directional", name: "Sun", enabled: true, color: "#fff4e0", intensity: 1.2, position: [4, 6, 2], castShadow: true }),
      ],
    },
  },
  {
    id: "dramatic",
    name: "Dramatic",
    description: "Dark backdrop and a strong side light. Makes metal and glass stand out.",
    look: {
      ...BASE,
      background: { mode: "color", color: "#14161c" },
      environment: { preset: "city", intensity: 0.45, rotation: -60 },
      shadows: { enabled: true, opacity: 0.8, blur: 2 },
      render: { exposure: 1.1, toneMapping: "neutral" },
      lights: [
        light({ id: "x", type: "directional", name: "Side light", enabled: true, color: "#ffffff", intensity: 2.8, position: [5, 3, -1], castShadow: true }),
        light({ id: "x", type: "point", name: "Rim light", enabled: true, color: "#9db4ff", intensity: 18, position: [-2, 2, -2] }),
      ],
    },
  },
  {
    id: "showroom",
    name: "Showroom",
    description: "Bright, glossy retail lighting with crisp reflections.",
    look: {
      ...BASE,
      background: { mode: "color", color: "#ffffff" },
      environment: { preset: "warehouse", intensity: 1.1, rotation: 0 },
      shadows: { enabled: true, opacity: 0.4, blur: 3 },
      lights: [
        light({ id: "x", type: "directional", name: "Overhead", enabled: true, color: "#ffffff", intensity: 1.8, position: [0, 6, 2], castShadow: true }),
      ],
    },
  },
  {
    id: "outdoor",
    name: "Outdoor",
    description: "Warm natural sunlight with the environment visible behind the product.",
    look: {
      ...BASE,
      background: { mode: "environment", color: "#cfe3f5" },
      environment: { preset: "park", intensity: 1, rotation: 90 },
      shadows: { enabled: true, opacity: 0.45, blur: 3 },
      lights: [
        light({ id: "x", type: "directional", name: "Sun", enabled: true, color: "#fff1d6", intensity: 2, position: [-4, 5, 3], castShadow: true }),
      ],
    },
  },
];

/** Returns a preset's look with new light ids, ready to apply to a config. */
export function instantiateLook(look: Look): Look {
  return { ...structuredClone(look), lights: withFreshIds(structuredClone(look.lights)) };
}
