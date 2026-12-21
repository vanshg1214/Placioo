import { describe, expect, it } from "vitest";

import { bakeArModel, eulerToQuaternion, hexToLinear } from "@/lib/ar/bake";
import { APP_NAME } from "@/lib/constants";
import { groundedPosition, sizeOf, transformedBounds } from "@/lib/editor/geometry";
import type { TransformConfig } from "@/lib/editor/schema";
import { analyzeGltf, measureExactBounds } from "@/lib/models/analyze";
import { buildGlb, parseGlb, type GltfJson } from "@/lib/models/glb";
import { makeGlb } from "./helpers/glb-builder";

const identity: TransformConfig = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };
const close = (actual: readonly number[], expected: readonly number[], digits = 4) =>
  expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, digits));

/** A GLB with two named materials on two primitives, so per-material edits can be told apart. */
function twoMaterialGlb(): Uint8Array {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0]);
  const bin = new Uint8Array(positions.buffer);
  const json: GltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      {
        primitives: [
          { attributes: { POSITION: 0 }, material: 0 } as never,
          { attributes: { POSITION: 1 }, material: 1 } as never,
        ],
      },
    ],
    materials: [
      { name: "Paint", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], roughnessFactor: 0.5 } },
      { name: "Glass" },
    ],
    accessors: [
      { count: 3, min: [0, 0, 0], max: [1, 1, 0] },
      { count: 3, min: [2, 0, 0], max: [3, 1, 0] },
    ],
    bufferViews: [{ buffer: 0, byteLength: bin.byteLength }],
    buffers: [{ byteLength: bin.byteLength }],
  };
  return buildGlb(json, bin);
}

const bake = (glb: Uint8Array, overrides: Parameters<typeof bakeArModel>[0]["materials"] = {}, transform = identity) =>
  bakeArModel({ glb, transform, materials: overrides });
const jsonOf = (glb: Uint8Array) => parseGlb(glb).json;

describe("colour and rotation maths", () => {
  it("converts sRGB hex to linear glTF factors", () => {
    close(hexToLinear("#ff0000"), [1, 0, 0]);
    close(hexToLinear("#000000"), [0, 0, 0]);
    close(hexToLinear("#808080"), [0.21586, 0.21586, 0.21586]);
  });

  it("produces unit quaternions that match known rotations", () => {
    close(eulerToQuaternion([0, 0, 0]), [0, 0, 0, 1]);
    close(eulerToQuaternion([0, 90, 0]), [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
    const q = eulerToQuaternion([30, 45, 60]);
    expect(Math.hypot(...q)).toBeCloseTo(1, 6);
  });
});

describe("bakeArModel: transform", () => {
  const source = makeGlb({ size: 1 });

  it("leaves the model untouched when nothing was edited", () => {
    const { glb, report } = bake(source);
    expect(report).toMatchObject({ materialsEdited: 0, partsHidden: 0, transformApplied: false, skipped: [] });
    close(report.size!, [1, 1, 1]);
    expect(jsonOf(glb).nodes).toHaveLength(1);
  });

  it("bakes the SAME size and placement the editor shows", () => {
    // This is the contract: what the editor measures must equal what the exported file measures.
    const native = { min: [0, 0, 0], max: [1, 1, 1] } as const;
    const transform: TransformConfig = { position: [0.3, 0, -0.2], rotation: [20, 45, 10], scale: 0.4 };

    const { glb, report } = bake(source, {}, transform);
    expect(report.transformApplied).toBe(true);

    const baked = parseGlb(glb);
    const measured = analyzeGltf(baked.json, baked.bin).size!;
    const expected = sizeOf(transformedBounds({ min: [...native.min], max: [...native.max] }, transform));
    close(measured, expected, 5);
  });

  it("bakes 'center & ground' so the base sits on the floor", () => {
    const native = { min: [0, 0, 0] as [number, number, number], max: [1, 1, 1] as [number, number, number] };
    const base: TransformConfig = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 0.5 };
    const transform = { ...base, position: groundedPosition(native, base) };

    const { glb } = bake(source, {}, transform);
    const wrapper = jsonOf(glb).nodes!.at(-1)!;
    // Position carried by the wrapper node places the (unit-box) base at y = 0.
    close(wrapper.translation!, transform.position);
    close(wrapper.scale!, [0.5, 0.5, 0.5]);
  });

  it("reports where the exported base ends up, so grounding is verifiable", () => {
    const native = { min: [0, 0, 0] as [number, number, number], max: [1, 1, 1] as [number, number, number] };
    const base: TransformConfig = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 0.5 };

    expect(bake(source, {}, base).report.minY).toBeCloseTo(0, 6); // already on the floor
    expect(bake(source, {}, { ...base, position: [0, 0.3, 0] }).report.minY).toBeCloseTo(0.3, 6); // floating 30 cm

    const grounded = { ...base, position: groundedPosition(native, { ...base, position: [0, 0.3, 0] }) };
    expect(bake(source, {}, grounded).report.minY).toBeCloseTo(0, 6);
  });

  it("wraps the scene roots without touching the originals", () => {
    const { glb } = bake(source, {}, { ...identity, scale: 2 });
    const json = jsonOf(glb);
    const scene = json.scenes![json.scene ?? 0];
    expect(scene.nodes).toEqual([json.nodes!.length - 1]);
    expect(json.nodes!.at(-1)!.children).toEqual([0]);
  });
});

describe("bakeArModel: standing on the floor", () => {
  const onFloor = (glb: Uint8Array, transform = identity) => bakeArModel({ glb, transform, materials: {}, ground: true });
  const boundsOf = (glb: Uint8Array) => measureExactBounds(parseGlb(glb).json, parseGlb(glb).bin)!;

  /** A thin diamond (corners on the axes): turned 45°, it is much smaller than the box around it. */
  function diamond(json: Partial<GltfJson> = {}): Uint8Array {
    const positions = new Float32Array([1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0]);
    const bin = new Uint8Array(positions.buffer);
    return buildGlb(
      {
        asset: { version: "2.0" },
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, rotation: eulerToQuaternion([0, 0, 45]) }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 4, min: [-1, -1, 0], max: [1, 1, 0] }],
        bufferViews: [{ buffer: 0, byteLength: bin.byteLength }],
        buffers: [{ byteLength: bin.byteLength }],
        ...json,
      },
      bin,
    );
  }

  it("grounds and centres a product that floats off to one side", () => {
    const { glb, report } = onFloor(makeGlb({ size: 2 }), { ...identity, position: [3, 0.5, -4] });
    close(report.shift!, [-4, -0.5, 3]);
    expect(report.minY).toBeCloseTo(0, 6);
    close(boundsOf(glb).min, [-1, 0, -1]);
    close(boundsOf(glb).max, [1, 2, 1]);
  });

  it("measures rotated parts by their real shape, so they don't hover", () => {
    const { glb, report } = onFloor(diamond());
    close(report.shift!, [0, Math.SQRT1_2, 0]); // the box around it would have said 1.41
    expect(boundsOf(glb).min[1]).toBeCloseTo(0, 6);
  });

  it("leaves a product alone when it already stands right, or can't be measured reliably", () => {
    const grounded = onFloor(onFloor(makeGlb({ size: 1 })).glb);
    expect(grounded.report.shift).toBeNull();
    for (const unmeasurable of [{ skins: [{}] }, { accessors: [{ componentType: 5126, count: 4, min: [-1, -1, 0], max: [1, 1, 0] }] }]) {
      expect(onFloor(diamond(unmeasurable)).report.shift).toBeNull();
    }
  });

  it("doesn't move wall products", () => {
    expect(bake(makeGlb({ size: 1 }), {}, { ...identity, position: [0, 1, 0] }).report.shift).toBeNull();
  });
});

describe("bakeArModel: materials", () => {
  const source = twoMaterialGlb();

  it("writes base colour as linear factors and keeps alpha", () => {
    const { glb, report } = bake(source, { "0:Paint": { baseColor: "#ff0000" } });
    const material = jsonOf(glb).materials![0] as { pbrMetallicRoughness: { baseColorFactor: number[] } };
    close(material.pbrMetallicRoughness.baseColorFactor, [1, 0, 0, 1]);
    expect(report.materialsEdited).toBe(1);
  });

  it("sets roughness and metalness", () => {
    const { glb } = bake(source, { "0:Paint": { roughness: 0.1, metalness: 1 } });
    const pbr = (jsonOf(glb).materials![0] as { pbrMetallicRoughness: Record<string, number> }).pbrMetallicRoughness;
    expect(pbr.roughnessFactor).toBe(0.1);
    expect(pbr.metallicFactor).toBe(1);
  });

  it("creates the PBR block for materials that had none", () => {
    const { glb } = bake(source, { "1:Glass": { roughness: 0.2 } });
    const pbr = (jsonOf(glb).materials![1] as { pbrMetallicRoughness: Record<string, number> }).pbrMetallicRoughness;
    expect(pbr.roughnessFactor).toBe(0.2);
  });

  it("turns on blending for partial opacity", () => {
    const { glb } = bake(source, { "0:Paint": { opacity: 0.4 } });
    const material = jsonOf(glb).materials![0] as { alphaMode: string; pbrMetallicRoughness: { baseColorFactor: number[] } };
    expect(material.alphaMode).toBe("BLEND");
    expect(material.pbrMetallicRoughness.baseColorFactor[3]).toBe(0.4);
  });

  it("writes emissive colour and strength (with the extension declared)", () => {
    const { glb } = bake(source, { "0:Paint": { emissive: "#00ff00", emissiveIntensity: 3 } });
    const json = jsonOf(glb);
    const material = json.materials![0] as { emissiveFactor: number[]; extensions: Record<string, { emissiveStrength: number }> };
    close(material.emissiveFactor, [0, 1, 0]);
    expect(material.extensions.KHR_materials_emissive_strength.emissiveStrength).toBe(3);
    expect(json.extensionsUsed).toContain("KHR_materials_emissive_strength");
  });

  it("hides a material by removing only its primitives", () => {
    const { glb, report } = bake(source, { "1:Glass": { visible: false } });
    const json = jsonOf(glb);
    expect(report.partsHidden).toBe(1);
    expect(json.meshes![0].primitives).toHaveLength(1);

    const baked = parseGlb(glb);
    expect(analyzeGltf(baked.json, baked.bin).triangles).toBe(1); // was 2
  });

  it("detaches a mesh whose every primitive was hidden", () => {
    const { glb } = bake(makeGlb({ json: { materials: [{ name: "Body" }] } }), { "0:Body": { visible: false } });
    const json = jsonOf(glb);
    expect(json.nodes![0].mesh).toBeUndefined();
    const baked = parseGlb(glb);
    expect(analyzeGltf(baked.json, baked.bin).triangles).toBe(0);
  });

  it("reports edits it cannot apply instead of failing or guessing", () => {
    const { report } = bake(source, {
      "7:Missing": { roughness: 0.3 }, // index doesn't exist
      "1:Paint": { roughness: 0.3 }, // index exists but the name changed
      "garbage": { roughness: 0.3 }, // not a valid key
    });
    expect(report.materialsEdited).toBe(0);
    expect(report.skipped).toHaveLength(3);
  });
});

describe("bakeArModel: safety", () => {
  it("never mutates its input bytes", () => {
    const source = twoMaterialGlb();
    const copy = source.slice();
    bake(source, { "0:Paint": { baseColor: "#123456", visible: true } }, { ...identity, scale: 3 });
    expect(source).toEqual(copy);
  });

  it("outputs a valid GLB that records its generator", () => {
    const { glb } = bake(twoMaterialGlb(), { "0:Paint": { roughness: 0.9 } }, { ...identity, rotation: [0, 90, 0] });
    expect(glb.byteLength % 4).toBe(0);
    expect(jsonOf(glb).asset?.generator).toBe(APP_NAME);
  });

  it("keeps compressed-mesh declarations intact (it never decodes geometry)", () => {
    const source = makeGlb({ extensionsUsed: ["KHR_draco_mesh_compression"], extensionsRequired: ["KHR_draco_mesh_compression"] });
    const json = jsonOf(bake(source, {}, { ...identity, scale: 2 }).glb);
    expect(json.extensionsRequired).toEqual(["KHR_draco_mesh_compression"]);
  });

  it("rejects a file that isn't a GLB", () => {
    expect(() => bake(new Uint8Array(64))).toThrow();
  });
});
