import { describe, expect, it } from "vitest";
import {
  BoxGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
} from "three";

import {
  centerOf,
  groundedPosition,
  scaleForLargestDimension,
  sizeOf,
  transformedBounds,
  viewFor,
  type Bounds,
} from "@/lib/editor/geometry";
import {
  applyAllOverrides,
  applyOverride,
  collectMaterials,
  effectiveValue,
  pruneOverride,
} from "@/lib/editor/materials";
import type { TransformConfig } from "@/lib/editor/schema";

const identity: TransformConfig = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };
const close = (actual: number[], expected: number[]) =>
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 5));

describe("geometry", () => {
  // A 2 × 1 × 1 m box floating 3 m above and 5 m beside the origin.
  const native: Bounds = { min: [4, 3, -0.5], max: [6, 4, 0.5] };

  it("measures size and centre", () => {
    expect(sizeOf(native)).toEqual([2, 1, 1]);
    expect(centerOf(native)).toEqual([5, 3.5, 0]);
  });

  it("applies scale and position to bounds", () => {
    const bounds = transformedBounds(native, { ...identity, scale: 2, position: [1, 0, 0] });
    close(sizeOf(bounds), [4, 2, 2]);
    close(bounds.min, [9, 6, -1]);
  });

  it("rotates bounds (90° about Y swaps X and Z extents)", () => {
    const bounds = transformedBounds(native, { ...identity, rotation: [0, 90, 0] });
    close(sizeOf(bounds), [1, 1, 2]);
  });

  it("grounds and centres the model", () => {
    const transform = { ...identity, position: groundedPosition(native, identity) };
    const bounds = transformedBounds(native, transform);
    close([bounds.min[1]], [0]); // base on the floor
    close([centerOf(bounds)[0], centerOf(bounds)[2]], [0, 0]); // centred
  });

  it("grounds correctly after rotation and scale", () => {
    const base = { position: [0, 0, 0], rotation: [30, 45, 10], scale: 0.5 } as TransformConfig;
    const bounds = transformedBounds(native, { ...base, position: groundedPosition(native, base) });
    close([bounds.min[1]], [0]);
    close([centerOf(bounds)[0], centerOf(bounds)[2]], [0, 0]);
  });

  it("scales to a real-world largest dimension", () => {
    const scale = scaleForLargestDimension(native, identity, 0.5);
    close(sizeOf(transformedBounds(native, { ...identity, scale })), [0.5, 0.25, 0.25]);
  });

  it("frames the model from every named view at the same distance", () => {
    const distances = (["front", "back", "left", "right", "three-quarter"] as const).map((name) => {
      const { position, target } = viewFor(name, native, 40, 1.6);
      return Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]);
    });
    for (const distance of distances) expect(distance).toBeCloseTo(distances[0], 5);
    expect(distances[0]).toBeGreaterThan(Math.hypot(...sizeOf(native)) / 2);
  });
});

describe("material overrides", () => {
  function build() {
    const shared = new MeshStandardMaterial({ name: "Paint", color: 0xff0000, roughness: 0.4, metalness: 0.1 });
    const glass = new MeshPhysicalMaterial({ name: "Glass", transmission: 1 });
    const unlit = new MeshBasicMaterial({ name: "Unlit" });
    const root = new Group();
    const a = new Mesh(new BoxGeometry(), shared);
    const b = new Mesh(new BoxGeometry(), shared);
    const c = new Mesh(new BoxGeometry(), glass);
    const d = new Mesh(new BoxGeometry(), unlit);
    root.add(a, b, c, d);
    return { root, shared, glass, unlit, a, b, c, d };
  }

  it("lists unique editable materials with stable keys", () => {
    const { root } = build();
    const entries = collectMaterials(root);
    expect(entries.map((e) => e.key)).toEqual(["0:Paint", "1:Glass"]);
    expect(entries[0].meshes).toHaveLength(2); // shared by two meshes
    expect(entries[1].extras).toEqual(["transmission"]);
  });

  it("never touches the original materials", () => {
    const { root, shared, a } = build();
    const entries = collectMaterials(root);
    applyOverride(entries[0], { baseColor: "#00ff00", roughness: 1 });

    expect(shared.color.getHexString()).toBe("ff0000");
    expect(shared.roughness).toBe(0.4);
    expect(a.material).not.toBe(shared);
  });

  it("applies overrides to every mesh sharing the material", () => {
    const { root, a, b } = build();
    const entries = collectMaterials(root);
    applyOverride(entries[0], { baseColor: "#0000ff", metalness: 0.9 });
    expect((a.material as MeshStandardMaterial).color.getHexString()).toBe("0000ff");
    expect(a.material).toBe(b.material);
    expect((b.material as MeshStandardMaterial).metalness).toBe(0.9);
  });

  it("returns to the exact original when the override is removed", () => {
    const { root } = build();
    const [paint] = collectMaterials(root);
    applyOverride(paint, { baseColor: "#123456", roughness: 0.9, opacity: 0.3, visible: false });
    applyOverride(paint, undefined);

    expect(paint.material.color.getHexString()).toBe("ff0000");
    expect(paint.material.roughness).toBeCloseTo(0.4);
    expect(paint.material.opacity).toBe(1);
    expect(paint.material.transparent).toBe(false);
    expect(paint.material.visible).toBe(true);
  });

  it("turns on blending only while opacity is below 1", () => {
    const { root } = build();
    const [paint] = collectMaterials(root);
    applyOverride(paint, { opacity: 0.5 });
    expect(paint.material.transparent).toBe(true);
    applyOverride(paint, { opacity: 1 });
    expect(paint.material.transparent).toBe(false);
  });

  it("applies a whole override map and ignores unknown keys", () => {
    const { root } = build();
    const entries = collectMaterials(root);
    applyAllOverrides(entries, { "0:Paint": { roughness: 0.1 }, "9:Gone": { roughness: 0.5 } });
    expect(entries[0].material.roughness).toBeCloseTo(0.1);
    expect(entries[1].material.roughness).toBe(1);
  });

  it("reports effective values and prunes overrides equal to the original", () => {
    const { root } = build();
    const [paint] = collectMaterials(root);
    expect(effectiveValue(paint, undefined, "roughness")).toBeCloseTo(0.4);
    expect(effectiveValue(paint, { roughness: 0.8 }, "roughness")).toBe(0.8);

    const pruned = pruneOverride(paint, { roughness: 0.4, baseColor: "#ff0000", metalness: 0.7 });
    expect(pruned).toEqual({ metalness: 0.7 });
  });
});

describe("material keys for the AR export", () => {
  it("use the glTF material index when one is provided", () => {
    const a = new MeshStandardMaterial({ name: "Second" });
    const b = new MeshStandardMaterial({ name: "First" });
    const root = new Group();
    // Visited in the opposite order from their position in the file.
    root.add(new Mesh(new BoxGeometry(), a), new Mesh(new BoxGeometry(), b));
    const fileIndex = new Map<Material, number>([[a, 1], [b, 0]]);

    const entries = collectMaterials(root, (material) => fileIndex.get(material));
    expect(entries.map((e) => e.key)).toEqual(["1:Second", "0:First"]);
  });

  it("mark viewer-only materials so no export can target them", () => {
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const [entry] = collectMaterials(root, () => undefined);
    expect(entry.key).toBe("x0:Material");
    expect(/^\d+:/.test(entry.key)).toBe(false);
  });
});
