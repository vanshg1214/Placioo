import { MathUtils, Vector3 } from "three";

import type { EditorConfig, EnvironmentPreset, Vec3 } from "@/lib/editor/schema";

/**
 * The part of a product's saved editor look that a PUBLIC page can reproduce.
 *
 * Visitors see products through <model-viewer>, which has no custom lights, so
 * only the environment, exposure, shadow, tone mapping, background and starting
 * camera carry over. The editor's lights do not; the 3D editor says so, and this
 * is the reason. The result is deliberately a close match, not an identical one.
 */
export interface ViewerLook {
  /** Exposure for model-viewer (editor exposure, nudged by environment brightness). */
  exposure: number;
  /** HDR image URL for a preset environment, or null for the built-in neutral one. */
  environmentUrl: string | null;
  /** 0–1. */
  shadowIntensity: number;
  /** 0–1. */
  shadowSoftness: number;
  toneMapping: "neutral" | "aces";
  /** Viewer backdrop colour, or null for transparent (the page shows through). */
  background: string | null;
  /** Starting camera, or null to let the viewer frame the model. */
  camera: { orbit: string; target: string; fov: number } | null;
}

/** Same public HDRIs the 3D editor's presets use (drei's asset set). */
const HDRI_ROOT = "https://raw.githack.com/pmndrs/drei-assets/456060a26bbeb8fdf79326f224b6d99b8bcce736/hdri/";

export const HDRI_FILES: Partial<Record<EnvironmentPreset, string>> = {
  studio: "studio_small_03_1k.hdr",
  city: "potsdamer_platz_1k.hdr",
  sunset: "venice_sunset_1k.hdr",
  dawn: "kiara_1_dawn_1k.hdr",
  warehouse: "empty_warehouse_01_1k.hdr",
  park: "rooitou_park_1k.hdr",
};

const round = (value: number, digits = 3) => Number(value.toFixed(digits));

/** Camera position/target (metres) → model-viewer's spherical `camera-orbit` and `camera-target`. */
export function cameraToOrbit(position: Vec3, target: Vec3): { orbit: string; target: string } {
  const offset = new Vector3(position[0] - target[0], position[1] - target[1], position[2] - target[2]);
  const radius = Math.max(offset.length(), 0.001);
  // model-viewer measures the azimuth from +Z toward +X and the polar angle down from +Y.
  const theta = MathUtils.radToDeg(Math.atan2(offset.x, offset.z));
  const phi = MathUtils.radToDeg(Math.acos(MathUtils.clamp(offset.y / radius, -1, 1)));
  return {
    orbit: `${round(theta, 1)}deg ${round(phi, 1)}deg ${round(radius)}m`,
    target: `${round(target[0])}m ${round(target[1])}m ${round(target[2])}m`,
  };
}

/** `shift`: how far the published model was moved from where the editor shows it; the camera follows. */
export function viewerLookFrom(config: EditorConfig, shift?: Vec3 | null): ViewerLook {
  const { environment, render, shadows, background, camera } = config;
  const file = HDRI_FILES[environment.preset];

  // Environment brightness is the nearest stand-in for the editor's lights; keep the effect modest.
  const environmentFactor = MathUtils.clamp(environment.intensity, 0.7, 1.4);
  const moved = (point: Vec3): Vec3 => (shift ? [point[0] + shift[0], point[1] + shift[1], point[2] + shift[2]] : point);
  const orbit = camera.position && camera.target ? cameraToOrbit(moved(camera.position), moved(camera.target)) : null;

  return {
    exposure: round(MathUtils.clamp(render.exposure * environmentFactor, 0.3, 3), 2),
    environmentUrl: file ? `${HDRI_ROOT}${file}` : null,
    shadowIntensity: shadows.enabled ? round(shadows.opacity, 2) : 0,
    shadowSoftness: round(MathUtils.clamp(shadows.blur / 8, 0, 1), 2),
    // model-viewer has no "none"; neutral is the closest honest default.
    toneMapping: render.toneMapping === "aces" ? "aces" : "neutral",
    background: background.mode === "color" ? background.color : null,
    camera: orbit ? { ...orbit, fov: camera.fov } : null,
  };
}
