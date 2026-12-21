import type { ModelStats } from "@/types/domain";
import type { GltfAccessor, GltfJson, GltfNode, GltfPrimitive } from "./glb";
import { readImageSize } from "./image-size";

type Mat4 = number[]; // column-major, as in glTF

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Safety valve: a malicious file can describe a tiny DAG that expands to billions of instances. */
const MAX_NODE_VISITS = 100_000;
const MAX_DEPTH = 64;

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function composeTrs(t: number[] = [0, 0, 0], q: number[] = [0, 0, 0, 1], s: number[] = [1, 1, 1]): Mat4 {
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function localMatrix(node: GltfNode): Mat4 {
  if (node.matrix?.length === 16) return node.matrix;
  return composeTrs(node.translation, node.rotation, node.scale);
}

function transformPoint(m: Mat4, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function trianglesIn(mode: number, vertexCount: number): number {
  if (mode === 4) return Math.floor(vertexCount / 3);
  if (mode === 5 || mode === 6) return Math.max(vertexCount - 2, 0);
  return 0; // points and lines render no triangles
}

interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

function rootNodeIndices(json: GltfJson): number[] {
  const nodes = json.nodes ?? [];
  const scene = json.scenes?.[json.scene ?? 0];
  if (scene?.nodes) return scene.nodes;

  // No scene declared: treat every node that is nobody's child as a root.
  const children = new Set(nodes.flatMap((node) => node.children ?? []));
  return nodes.map((_, index) => index).filter((index) => !children.has(index));
}

interface Geometry {
  triangles: number;
  vertices: number;
  bounds: Bounds | null;
}

/** Calls `onPrimitive` for every mesh part placed in the default scene, with its world transform. */
function forEachPrimitive(json: GltfJson, onPrimitive: (primitive: GltfPrimitive, world: Mat4) => void): void {
  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  let visits = 0;

  function visit(index: number, parent: Mat4, depth: number): void {
    const node = nodes[index];
    if (!node || depth > MAX_DEPTH || visits >= MAX_NODE_VISITS) return;
    visits += 1;

    const world = multiply(parent, localMatrix(node));
    if (node.mesh !== undefined) {
      for (const primitive of meshes[node.mesh]?.primitives ?? []) onPrimitive(primitive, world);
    }
    for (const child of node.children ?? []) visit(child, world, depth + 1);
  }

  for (const root of rootNodeIndices(json)) visit(root, IDENTITY, 0);
}

function extend(bounds: Bounds | null, [x, y, z]: readonly [number, number, number]): Bounds {
  if (!bounds) return { min: [x, y, z], max: [x, y, z] };
  bounds.min = [Math.min(bounds.min[0], x), Math.min(bounds.min[1], y), Math.min(bounds.min[2], z)];
  bounds.max = [Math.max(bounds.max[0], x), Math.max(bounds.max[1], y), Math.max(bounds.max[2], z)];
  return bounds;
}

/** What one stored unit is worth: compact files store whole numbers that stand for -1 to 1. */
function unitOf(accessor: GltfAccessor): number {
  if (!accessor.normalized) return 1;
  return { 5120: 1 / 127, 5121: 1 / 255, 5122: 1 / 32767, 5123: 1 / 65535 }[accessor.componentType ?? 5126] ?? 1;
}

/** The eight corners of a part's own box, placed in the world; null when the file doesn't state the box. */
function worldCorners(position: GltfAccessor, world: Mat4): Array<[number, number, number]> | null {
  const { min, max } = position;
  if (min?.length !== 3 || max?.length !== 3) return null;
  const unit = unitOf(position);
  const corners: Array<[number, number, number]> = [];
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) corners.push(transformPoint(world, x * unit, y * unit, z * unit));
    }
  }
  return corners;
}

function measureGeometry(json: GltfJson): Geometry {
  const accessors = json.accessors ?? [];
  let triangles = 0;
  let vertices = 0;
  let bounds: Bounds | null = null;

  forEachPrimitive(json, (primitive, world) => {
    const position = accessors[primitive.attributes?.POSITION ?? -1];
    if (!position) return;

    const indexCount = primitive.indices === undefined ? undefined : accessors[primitive.indices]?.count;
    triangles += trianglesIn(primitive.mode ?? 4, indexCount ?? position.count);
    vertices += position.count;
    for (const corner of worldCorners(position, world) ?? []) bounds = extend(bounds, corner);
  });

  return { triangles, vertices, bounds };
}

/** True when a box stays a box: no rotation other than quarter turns. */
function keepsBoxes(m: Mat4): boolean {
  return [0, 4, 8].every((column) => {
    const values = [m[column], m[column + 1], m[column + 2]].map(Math.abs);
    const largest = Math.max(...values);
    return values.filter((value) => value > largest * 1e-6).length <= 1;
  });
}

const COMPONENT_READERS: Record<number, { bytes: number; read: (view: DataView, at: number) => number }> = {
  5120: { bytes: 1, read: (view, at) => view.getInt8(at) },
  5121: { bytes: 1, read: (view, at) => view.getUint8(at) },
  5122: { bytes: 2, read: (view, at) => view.getInt16(at, true) },
  5123: { bytes: 2, read: (view, at) => view.getUint16(at, true) },
  5126: { bytes: 4, read: (view, at) => view.getFloat32(at, true) },
};

/**
 * Like `measureBounds`, but never larger than the model really is.
 *
 * Boxes around rotated parts stick out past the part itself, which would leave a
 * product hovering when its "lowest point" is put on the floor. Rotated parts are
 * therefore measured vertex by vertex. Null when that can't be done reliably
 * (compressed geometry, skeletons, instancing).
 */
export function measureExactBounds(json: GltfJson, bin: Uint8Array | null): Bounds | null {
  if (json.skins?.length || json.extensionsUsed?.includes("EXT_mesh_gpu_instancing")) return null;
  const view = bin ? new DataView(bin.buffer, bin.byteOffset, bin.byteLength) : null;
  let bounds: Bounds | null = null;
  let reliable = true;

  forEachPrimitive(json, (primitive, world) => {
    if (!reliable) return;
    const position = json.accessors?.[primitive.attributes?.POSITION ?? -1];
    if (!position) return;

    const corners = keepsBoxes(world) ? worldCorners(position, world) : null;
    if (corners) {
      for (const corner of corners) bounds = extend(bounds, corner);
      return;
    }

    const bufferView = json.bufferViews?.[position.bufferView ?? -1];
    const reader = COMPONENT_READERS[position.componentType ?? 0];
    const compressed = primitive.extensions?.KHR_draco_mesh_compression || bufferView?.extensions;
    if (!view || !bufferView || !reader || compressed || position.sparse || bufferView.buffer !== 0 || json.buffers?.[0]?.uri) {
      reliable = false;
      return;
    }
    const start = (bufferView.byteOffset ?? 0) + (position.byteOffset ?? 0);
    const stride = bufferView.byteStride ?? reader.bytes * 3;
    if (start + stride * (position.count - 1) + reader.bytes * 3 > view.byteLength) {
      reliable = false;
      return;
    }
    const unit = unitOf(position);
    for (let i = 0; i < position.count; i += 1) {
      const at = start + i * stride;
      const [x, y, z] = [0, 1, 2].map((axis) => reader.read(view, at + axis * reader.bytes) * unit);
      bounds = extend(bounds, transformPoint(world, x, y, z));
    }
  });

  return reliable ? bounds : null;
}

function decodeBase64(base64: string): Uint8Array | null {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function imageBytes(json: GltfJson, bin: Uint8Array | null, index: number): Uint8Array | null {
  const image = json.images?.[index];
  if (!image) return null;

  if (image.bufferView !== undefined) {
    const view = json.bufferViews?.[image.bufferView];
    if (!view || !bin) return null;
    const start = view.byteOffset ?? 0;
    return bin.subarray(start, start + view.byteLength);
  }

  const match = image.uri?.match(/^data:[^;,]+;base64,(.*)$/);
  return match ? decodeBase64(match[1]) : null;
}

function measureLargestTexture(json: GltfJson, bin: Uint8Array | null): number | null {
  let largest: number | null = null;
  for (let index = 0; index < (json.images?.length ?? 0); index += 1) {
    const bytes = imageBytes(json, bin, index);
    const size = bytes ? readImageSize(bytes) : null;
    if (size) largest = Math.max(largest ?? 0, size.width, size.height);
  }
  return largest;
}

/** World-space bounds of the default scene, or null when the model has no measurable geometry. */
export function measureBounds(json: GltfJson): { min: [number, number, number]; max: [number, number, number] } | null {
  return measureGeometry(json).bounds;
}

/** Computes display and budget statistics for a parsed glTF. Pure and synchronous. */
export function analyzeGltf(json: GltfJson, bin: Uint8Array | null): ModelStats {
  const { triangles, vertices, bounds } = measureGeometry(json);

  return {
    triangles,
    vertices,
    meshes: json.meshes?.length ?? 0,
    materials: json.materials?.length ?? 0,
    textures: json.textures?.length ?? 0,
    animations: json.animations?.length ?? 0,
    maxTextureSize: measureLargestTexture(json, bin),
    size: bounds
      ? [
          bounds.max[0] - bounds.min[0],
          bounds.max[1] - bounds.min[1],
          bounds.max[2] - bounds.min[2],
        ]
      : null,
    extensionsUsed: [...(json.extensionsUsed ?? [])].sort(),
  };
}
