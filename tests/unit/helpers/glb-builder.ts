import { buildGlb, type GltfJson } from "@/lib/models/glb";

/** Options for a synthetic model made of `triangles` triangles in a unit-sized box. */
export interface FixtureOptions {
  triangles?: number;
  /** Edge length of the model's bounding box, in metres. */
  size?: number;
  materials?: number;
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  json?: Partial<GltfJson>;
}

/** Builds a minimal valid GLB: one mesh, one node, indexed triangles. */
export function makeGlb({
  triangles = 1,
  size = 1,
  materials = 1,
  extensionsUsed,
  extensionsRequired,
  json: overrides,
}: FixtureOptions = {}): Uint8Array {
  const vertexCount = triangles * 3;
  const positions = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i += 1) {
    // Spread vertices over the box so min/max span exactly `size` on every axis.
    positions[i * 3] = i === 0 ? 0 : i === 1 ? size : 0;
    positions[i * 3 + 1] = i === 0 ? 0 : i === 2 ? size : 0;
    positions[i * 3 + 2] = i === vertexCount - 1 ? size : 0;
  }
  const bin = new Uint8Array(positions.buffer);

  const json: GltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, ...(materials ? { material: 0 } : {}) }] }],
    materials: Array.from({ length: materials }, () => ({})),
    accessors: [
      { count: vertexCount, min: [0, 0, 0], max: [size, size, size] },
    ],
    bufferViews: [{ buffer: 0, byteLength: bin.byteLength }],
    buffers: [{ byteLength: bin.byteLength }],
    ...(extensionsUsed && { extensionsUsed }),
    ...(extensionsRequired && { extensionsRequired }),
    ...overrides,
  };

  return buildGlb(json, bin);
}

export function asFile(bytes: Uint8Array | string, name: string): Blob & { name: string } {
  const blob = new Blob([bytes as BlobPart]);
  return Object.assign(blob, { name });
}
