import { describe, expect, it } from "vitest";

import { analyzeGltf } from "@/lib/models/analyze";
import { MODEL_LIMITS } from "@/lib/models/constants";
import { buildGlb, hasGlbMagic, parseGlb } from "@/lib/models/glb";
import { readImageSize } from "@/lib/models/image-size";
import { inspectModelFile } from "@/lib/models/inspect";
import { asFile, makeGlb } from "./helpers/glb-builder";

const codes = (issues: { code: string }[]) => issues.map((issue) => issue.code);

describe("GLB container", () => {
  it("round-trips JSON and binary chunks", () => {
    const bytes = buildGlb({ asset: { version: "2.0" } }, new Uint8Array([1, 2, 3]));
    expect(hasGlbMagic(bytes)).toBe(true);
    expect(bytes.byteLength % 4).toBe(0);

    const parsed = parseGlb(bytes);
    expect(parsed.json.asset?.version).toBe("2.0");
    expect([...(parsed.bin ?? [])].slice(0, 3)).toEqual([1, 2, 3]);
  });

  it("rejects files without the glTF magic", () => {
    expect(() => parseGlb(new Uint8Array(64))).toThrowError(/isn't a GLB/);
  });

  it("rejects truncated files", () => {
    const bytes = makeGlb();
    expect(() => parseGlb(bytes.subarray(0, bytes.byteLength - 8))).toThrowError(/truncated/);
  });
});

describe("analyzeGltf", () => {
  it("counts triangles, vertices and size", () => {
    const { json, bin } = parseGlb(makeGlb({ triangles: 10, size: 2 }));
    const stats = analyzeGltf(json, bin);
    expect(stats.triangles).toBe(10);
    expect(stats.vertices).toBe(30);
    expect(stats.size).toEqual([2, 2, 2]);
    expect(stats.materials).toBe(1);
  });

  it("applies node transforms to the bounding box", () => {
    const { json, bin } = parseGlb(makeGlb({ size: 1 }));
    json.nodes = [{ mesh: 0, scale: [3, 3, 3] }];
    expect(analyzeGltf(json, bin).size).toEqual([3, 3, 3]);
  });

  it("counts every instance of a shared mesh", () => {
    const { json, bin } = parseGlb(makeGlb({ triangles: 4 }));
    json.nodes = [{ children: [1, 2] }, { mesh: 0 }, { mesh: 0, translation: [5, 0, 0] }];
    json.scenes = [{ nodes: [0] }];
    expect(analyzeGltf(json, bin).triangles).toBe(8);
  });

  it("survives a cyclic node graph", () => {
    const { json, bin } = parseGlb(makeGlb());
    json.nodes = [{ mesh: 0, children: [0] }];
    expect(() => analyzeGltf(json, bin)).not.toThrow();
  });
});

describe("readImageSize", () => {
  it("reads PNG dimensions", () => {
    const png = new Uint8Array(32);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    new DataView(png.buffer).setUint32(16, 1024);
    new DataView(png.buffer).setUint32(20, 512);
    expect(readImageSize(png)).toEqual({ width: 1024, height: 512 });
  });

  it("reads JPEG dimensions from the SOF marker", () => {
    // SOI, APP0(len 4), SOF0(len 11): precision, height 300, width 600.
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x01, 0x2c, 0x02, 0x58, 0x03,
      0x00, 0x00, 0x00,
    ]);
    expect(readImageSize(jpeg)).toEqual({ width: 600, height: 300 });
  });

  it("returns null for unknown data", () => {
    expect(readImageSize(new Uint8Array(40))).toBeNull();
  });
});

describe("inspectModelFile", () => {
  it("accepts a valid GLB and returns stats", async () => {
    const result = await inspectModelFile(asFile(makeGlb({ triangles: 12 }), "chair.glb"));
    expect(result.ok).toBe(true);
    expect(result.format).toBe("glb");
    expect(result.stats?.triangles).toBe(12);
    expect(result.glb).not.toBeNull();
  });

  it("rejects the wrong extension", async () => {
    const result = await inspectModelFile(asFile(makeGlb(), "chair.obj"));
    expect(result.ok).toBe(false);
    expect(codes(result.issues)).toContain("bad_extension");
  });

  it("rejects an empty file", async () => {
    const result = await inspectModelFile(asFile(new Uint8Array(0), "empty.glb"));
    expect(codes(result.issues)).toContain("empty_file");
  });

  it("rejects a non-GLB renamed to .glb", async () => {
    const result = await inspectModelFile(asFile(new Uint8Array(200).fill(7), "fake.glb"));
    expect(result.ok).toBe(false);
    expect(result.glb).toBeNull();
    expect(codes(result.issues)).toContain("bad_magic");
  });

  it("detects a .gltf renamed to .glb", async () => {
    const result = await inspectModelFile(asFile('{"asset":{"version":"2.0"}}', "model.glb"));
    expect(codes(result.issues)).toContain("looks_like_gltf");
  });

  it("rejects models with no geometry", async () => {
    const result = await inspectModelFile(
      asFile(buildGlb({ asset: { version: "2.0" }, scenes: [{ nodes: [] }], nodes: [] }, null), "empty-scene.glb"),
    );
    expect(codes(result.issues)).toContain("no_geometry");
  });

  it("rejects models over the triangle limit", async () => {
    const result = await inspectModelFile(
      asFile(makeGlb({ triangles: MODEL_LIMITS.maxTriangles + 1 }), "huge.glb"),
    );
    expect(result.ok).toBe(false);
    expect(codes(result.issues)).toContain("too_many_triangles");
  });

  it("warns, but accepts, heavy triangle counts", async () => {
    const result = await inspectModelFile(
      asFile(makeGlb({ triangles: MODEL_LIMITS.recommendedTriangles + 1 }), "heavy.glb"),
    );
    expect(result.ok).toBe(true);
    expect(codes(result.issues)).toContain("heavy_triangles");
  });

  it("warns about implausible scale", async () => {
    const result = await inspectModelFile(asFile(makeGlb({ size: 5000 }), "huge-scale.glb"));
    expect(result.ok).toBe(true);
    expect(codes(result.issues)).toContain("suspicious_scale");
  });

  it("rejects required extensions viewers can't display", async () => {
    const result = await inspectModelFile(
      asFile(makeGlb({ extensionsRequired: ["VENDOR_exotic"] }), "exotic.glb"),
    );
    expect(codes(result.issues)).toContain("unsupported_extension");
  });

  it("notes Quick Look fidelity risks as advice, not errors", async () => {
    const result = await inspectModelFile(
      asFile(makeGlb({ extensionsUsed: ["KHR_materials_transmission"] }), "glass.glb"),
    );
    expect(result.ok).toBe(true);
    expect(codes(result.issues)).toContain("quick_look_fidelity");
  });

  it("rejects GLBs that reference external files", async () => {
    const result = await inspectModelFile(
      asFile(makeGlb({ json: { images: [{ uri: "texture.png" }] } }), "external.glb"),
    );
    expect(codes(result.issues)).toContain("external_resources");
  });

  it("converts a self-contained .gltf to GLB", async () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const base64 = Buffer.from(positions.buffer).toString("base64");
    const gltf = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ count: 3, min: [0, 0, 0], max: [1, 1, 0] }],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${base64}` }],
    };
    const result = await inspectModelFile(asFile(JSON.stringify(gltf), "tri.gltf"));
    expect(result.ok).toBe(true);
    expect(result.format).toBe("gltf");
    expect(result.stats?.triangles).toBe(1);

    const bytes = new Uint8Array(await result.glb!.arrayBuffer());
    expect(hasGlbMagic(bytes)).toBe(true);
  });

  it("rejects a .gltf that needs separate files", async () => {
    const gltf = { asset: { version: "2.0" }, buffers: [{ byteLength: 10, uri: "scene.bin" }] };
    const result = await inspectModelFile(asFile(JSON.stringify(gltf), "split.gltf"));
    expect(result.ok).toBe(false);
    expect(codes(result.issues)).toContain("gltf_conversion");
  });
});
