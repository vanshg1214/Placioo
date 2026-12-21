import { APP_NAME } from "@/lib/constants";
import { measureBounds, measureExactBounds } from "@/lib/models/analyze";
import { buildGlb, parseGlb, type GltfJson, type GltfNode } from "@/lib/models/glb";
import type { MaterialOverride, TransformConfig } from "@/lib/editor/schema";

/**
 * "Baking" turns the editor's asset edits into a self-contained AR-ready GLB.
 *
 * Native AR (Scene Viewer, Quick Look) knows nothing about our editor, so
 * edits that change the PRODUCT (size, placement, material colour/finish) must
 * be written into the file itself. Edits that only change the LOOK (lights,
 * environment, camera) cannot be carried into AR and are not baked.
 *
 * This works directly on the glTF JSON instead of decoding meshes:
 *  - size/placement: the scene's root nodes are wrapped in one node that
 *    carries the transform, so geometry is never touched (and compressed
 *    meshes, Draco/meshopt, stay compressed),
 *  - materials: factors on the material records are rewritten,
 *  - hidden materials: their primitives are removed,
 *  - floor products: the base is put exactly on the floor, centred on the origin.
 * The original file is never modified; the result is a new GLB.
 */

export interface BakeInput {
  glb: Uint8Array;
  transform: TransformConfig;
  materials: Record<string, MaterialOverride>;
  /**
   * Put the base on the floor, centred. AR apps hold a product by its origin, so
   * one whose origin is elsewhere hovers, sinks, or swings as you walk around it.
   */
  ground?: boolean;
}

export interface BakeReport {
  materialsEdited: number;
  partsHidden: number;
  transformApplied: boolean;
  /** Edits that couldn't be applied, in plain language (e.g. the model was replaced since). */
  skipped: string[];
  /** Measured from the exported file itself: real-world size in metres, or null if unmeasurable. */
  size: [number, number, number] | null;
  /** Height of the exported model's lowest point above y = 0, in metres. */
  minY: number | null;
  /** How far grounding moved the model, in metres; null when it didn't need to (or couldn't be measured). */
  shift: [number, number, number] | null;
}

export interface BakeResult {
  glb: Uint8Array;
  report: BakeReport;
}

type JsonMaterial = NonNullable<GltfJson["materials"]>[number] & {
  name?: string;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    metallicFactor?: number;
    roughnessFactor?: number;
    [key: string]: unknown;
  };
  emissiveFactor?: number[];
  alphaMode?: string;
  extensions?: Record<string, unknown>;
};

const EMISSIVE_STRENGTH = "KHR_materials_emissive_strength";

export function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/** "#rrggbb" (sRGB) → [r, g, b] linear, as glTF factors require. */
export function hexToLinear(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => srgbToLinear(c / 255)) as [number, number, number];
}

/** Unit quaternion [x, y, z, w] for Euler angles in degrees, applied in X→Y→Z order like three.js. */
export function eulerToQuaternion(rotationDegrees: readonly [number, number, number]): [number, number, number, number] {
  const [x, y, z] = rotationDegrees.map((deg) => (deg * Math.PI) / 360); // half angles
  const [c1, c2, c3] = [Math.cos(x), Math.cos(y), Math.cos(z)];
  const [s1, s2, s3] = [Math.sin(x), Math.sin(y), Math.sin(z)];
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

const isIdentity = (t: TransformConfig) =>
  t.scale === 1 && t.position.every((v) => v === 0) && t.rotation.every((v) => v === 0);

/** Wraps the default scene's root nodes in one node that places them. */
function wrapScene(json: GltfJson, name: string, placement: Pick<GltfNode, "translation" | "rotation" | "scale">): void {
  json.nodes ??= [];
  json.scenes ??= [{ nodes: json.nodes.map((_, index) => index).filter((index) => !json.nodes?.some((node) => node.children?.includes(index))) }];
  const sceneIndex = json.scene ?? 0;
  const scene = json.scenes[sceneIndex] ?? json.scenes[0];
  const roots = scene.nodes ?? [];

  const wrapper = { name, ...placement, children: roots };
  json.nodes.push(wrapper);
  scene.nodes = [json.nodes.length - 1];
}

/** Moves less than this (0.1 mm) are invisible and not worth another node. */
const SHIFT_TOLERANCE = 0.0001;

function parseKey(key: string): { index: number; name: string } | null {
  const match = /^(\d+):(.*)$/.exec(key);
  return match ? { index: Number(match[1]), name: match[2] } : null;
}

/** Writes one override into a glTF material record. */
function applyMaterial(material: JsonMaterial, override: MaterialOverride, json: GltfJson): void {
  const pbr = (material.pbrMetallicRoughness ??= {});

  if (override.baseColor !== undefined) {
    const alpha = pbr.baseColorFactor?.[3] ?? 1;
    pbr.baseColorFactor = [...hexToLinear(override.baseColor), alpha];
  }
  if (override.roughness !== undefined) pbr.roughnessFactor = override.roughness;
  if (override.metalness !== undefined) pbr.metallicFactor = override.metalness;

  if (override.opacity !== undefined) {
    const [r, g, b] = pbr.baseColorFactor ?? [1, 1, 1, 1];
    pbr.baseColorFactor = [r, g, b, override.opacity];
    if (override.opacity < 1 && material.alphaMode !== "BLEND") material.alphaMode = "BLEND";
  }

  if (override.emissive !== undefined) {
    material.emissiveFactor = hexToLinear(override.emissive);
  }
  if (override.emissiveIntensity !== undefined) {
    const extensions = (material.extensions ??= {});
    if (override.emissiveIntensity === 1) {
      delete extensions[EMISSIVE_STRENGTH];
    } else {
      extensions[EMISSIVE_STRENGTH] = { emissiveStrength: override.emissiveIntensity };
      json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), EMISSIVE_STRENGTH])];
    }
    if (Object.keys(extensions).length === 0) delete material.extensions;
  }
}

/** Removes every primitive that uses `materialIndex`. Returns how many were removed. */
function hideMaterial(json: GltfJson, materialIndex: number): number {
  let removed = 0;
  for (const mesh of json.meshes ?? []) {
    const before = mesh.primitives?.length ?? 0;
    mesh.primitives = mesh.primitives?.filter((primitive) => (primitive as { material?: number }).material !== materialIndex);
    removed += before - (mesh.primitives?.length ?? 0);
  }
  // A mesh with no primitives left would be invalid; detach it from its nodes.
  json.meshes?.forEach((mesh, meshIndex) => {
    if ((mesh.primitives?.length ?? 0) === 0) {
      for (const node of json.nodes ?? []) if (node.mesh === meshIndex) delete node.mesh;
    }
  });
  return removed;
}

/** Applies the editor's asset edits to a copy of the GLB. Pure; throws only if the GLB itself is invalid. */
export function bakeArModel({ glb, transform, materials, ground = false }: BakeInput): BakeResult {
  const { json: source, bin } = parseGlb(glb);
  const json = structuredClone(source);
  const report: BakeReport = { materialsEdited: 0, partsHidden: 0, transformApplied: false, skipped: [], size: null, minY: null, shift: null };

  // Materials first: indices refer to the original arrays and must not shift.
  const toHide: number[] = [];
  for (const [key, override] of Object.entries(materials)) {
    const parsed = parseKey(key);
    const material = parsed ? (json.materials?.[parsed.index] as JsonMaterial | undefined) : undefined;

    if (!parsed || !material) {
      report.skipped.push(`A material edit no longer matches this model (“${key}”).`);
      continue;
    }
    if ((material.name || "Material") !== parsed.name) {
      report.skipped.push(`“${parsed.name}” was edited, but the model's materials have changed since.`);
      continue;
    }

    if (override.visible === false) toHide.push(parsed.index);
    const { visible: _visible, ...appearance } = override;
    void _visible;
    if (Object.keys(appearance).length > 0) {
      applyMaterial(material, appearance, json);
      report.materialsEdited += 1;
    }
  }
  for (const index of toHide) report.partsHidden += hideMaterial(json, index);

  if (!isIdentity(transform)) {
    wrapScene(json, "AR root", {
      translation: [...transform.position],
      rotation: eulerToQuaternion(transform.rotation),
      scale: [transform.scale, transform.scale, transform.scale],
    });
    report.transformApplied = true;
  }

  if (ground) {
    const at = measureExactBounds(json, bin);
    if (at) {
      const shift: [number, number, number] = [-(at.min[0] + at.max[0]) / 2, -at.min[1], -(at.min[2] + at.max[2]) / 2];
      if (shift.some((metres) => Math.abs(metres) > SHIFT_TOLERANCE)) {
        wrapScene(json, "AR floor", { translation: shift });
        report.shift = shift;
      }
    }
  }

  json.asset = { ...json.asset, version: "2.0", generator: APP_NAME };

  // Measure what we actually produced, rather than trusting the maths that produced it.
  const bounds = (ground ? measureExactBounds(json, bin) : null) ?? measureBounds(json);
  if (bounds) {
    report.size = [bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]];
    report.minY = bounds.min[1];
  }
  return { glb: buildGlb(json, bin), report };
}
