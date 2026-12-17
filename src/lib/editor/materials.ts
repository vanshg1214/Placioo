import {
  Color,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Material,
  type Object3D,
} from "three";

import type { MaterialOverride, MaterialProp } from "./schema";

type EditableMaterial = MeshStandardMaterial | MeshPhysicalMaterial;

function isEditable(material: Material): material is EditableMaterial {
  return material instanceof MeshStandardMaterial; // MeshPhysicalMaterial extends it
}

/** Values a material had when the model was loaded; what "Reset" returns to. */
export interface MaterialSnapshot {
  baseColor: string;
  roughness: number;
  metalness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  transparent: boolean;
}

export interface MaterialEntry {
  /** Stable key stored in saved configs: "<index>:<name>". */
  key: string;
  name: string;
  /** Working copies the editor mutates. Never the loader's originals. */
  material: EditableMaterial;
  original: MaterialSnapshot;
  /** Meshes that use this material, for visibility and highlighting. */
  meshes: Mesh[];
  /** True when the material has a base-colour texture (colour then tints it). */
  hasTexture: boolean;
  /** Advanced glTF features this editor leaves untouched. */
  extras: string[];
}

export function snapshotMaterial(material: EditableMaterial): MaterialSnapshot {
  return {
    baseColor: `#${material.color.getHexString()}`,
    roughness: material.roughness,
    metalness: material.metalness,
    emissive: `#${material.emissive.getHexString()}`,
    emissiveIntensity: material.emissiveIntensity,
    opacity: material.opacity,
    transparent: material.transparent,
  };
}

export const materialKey = (index: number, name: string) => `${index}:${name || "Material"}`;

function advancedFeatures(material: EditableMaterial): string[] {
  if (!(material instanceof MeshPhysicalMaterial)) return [];
  const extras: string[] = [];
  if (material.transmission > 0) extras.push("transmission");
  if (material.clearcoat > 0) extras.push("clearcoat");
  if (material.sheen > 0) extras.push("sheen");
  if (material.iridescence > 0) extras.push("iridescence");
  return extras;
}

/**
 * Gives every mesh its own editable copy of its material(s) and lists them.
 *
 * glTF materials are shared between meshes and by the loader's cache, so the
 * editor must never mutate the originals: it works on clones, and resetting is
 * just re-applying the snapshot. Unsupported types (e.g. unlit) are left
 * untouched and not listed.
 */
export function collectMaterials(
  root: Object3D,
  /**
   * Position of a material in the glTF file's `materials` array. Keys built from it are
   * the same ones the AR export uses to find the material again. Without it, keys fall back
   * to the order materials are first visited (only for tests and non-glTF scenes).
   */
  gltfIndexOf?: (material: Material) => number | undefined,
): MaterialEntry[] {
  const clones = new Map<Material, MaterialEntry>();
  const entries: MaterialEntry[] = [];

  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;

    const assign = (source: Material): Material => {
      if (!isEditable(source)) return source;

      let entry = clones.get(source);
      if (!entry) {
        const copy = source.clone() as EditableMaterial;
        const gltfIndex = gltfIndexOf?.(source);
        entry = {
          // "x" marks materials that exist only in the viewer (e.g. the loader's default), which no export can target.
          key: gltfIndexOf && gltfIndex === undefined ? `x${entries.length}:${source.name || "Material"}` : materialKey(gltfIndex ?? entries.length, source.name),
          name: source.name || `Material ${entries.length + 1}`,
          material: copy,
          original: snapshotMaterial(source),
          meshes: [],
          hasTexture: Boolean(source.map),
          extras: advancedFeatures(source),
        };
        clones.set(source, entry);
        entries.push(entry);
      }
      if (!entry.meshes.includes(object)) entry.meshes.push(object);
      return entry.material;
    };

    object.material = Array.isArray(object.material) ? object.material.map(assign) : assign(object.material);
  });

  return entries;
}

/**
 * Makes `entry.material` equal "original + override". Properties without an
 * override return to their original value, which is what makes undo and
 * "reset" exact.
 */
export function applyOverride(entry: MaterialEntry, override: MaterialOverride | undefined): void {
  const { material, original } = entry;
  const o = override ?? {};

  material.color.set(o.baseColor ?? original.baseColor);
  material.roughness = o.roughness ?? original.roughness;
  material.metalness = o.metalness ?? original.metalness;
  material.emissive.set(o.emissive ?? original.emissive);
  material.emissiveIntensity = o.emissiveIntensity ?? original.emissiveIntensity;

  material.opacity = o.opacity ?? original.opacity;
  // Opacity below 1 needs blending; otherwise restore whatever the file asked for.
  material.transparent = (o.opacity ?? original.opacity) < 1 ? true : original.transparent;
  material.visible = o.visible ?? true;
  material.needsUpdate = true;
}

export function applyAllOverrides(entries: readonly MaterialEntry[], overrides: Record<string, MaterialOverride>): void {
  for (const entry of entries) applyOverride(entry, overrides[entry.key]);
}

/** Effective value of a property: override if set, otherwise the original. */
export function effectiveValue<P extends MaterialProp>(
  entry: Pick<MaterialEntry, "original">,
  override: MaterialOverride | undefined,
  prop: P,
): NonNullable<MaterialOverride[P]> {
  const value = override?.[prop];
  if (value !== undefined) return value as NonNullable<MaterialOverride[P]>;

  const { original } = entry;
  const fallback = {
    baseColor: original.baseColor,
    roughness: original.roughness,
    metalness: original.metalness,
    emissive: original.emissive,
    emissiveIntensity: original.emissiveIntensity,
    opacity: original.opacity,
    visible: true,
  } satisfies Record<MaterialProp, unknown>;
  return fallback[prop] as NonNullable<MaterialOverride[P]>;
}

/** Removes override entries that equal the original, so "reset to original" leaves no residue. */
export function pruneOverride(entry: Pick<MaterialEntry, "original">, override: MaterialOverride): MaterialOverride {
  const pruned: MaterialOverride = {};
  for (const prop of Object.keys(override) as MaterialProp[]) {
    const value = override[prop];
    if (value === undefined) continue;
    const original = effectiveValue(entry, undefined, prop);
    const same =
      typeof value === "number" && typeof original === "number"
        ? Math.abs(value - original) < 1e-4
        : typeof value === "string"
          ? new Color(value).equals(new Color(original as string))
          : value === original;
    if (!same) (pruned as Record<string, unknown>)[prop] = value;
  }
  return pruned;
}
