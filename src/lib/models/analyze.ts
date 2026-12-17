import type { ModelStats } from "@/types/domain";
import type { GltfJson, GltfNode, GltfPrimitive } from "./glb";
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

function measureGeometry(json: GltfJson): Geometry {
  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const accessors = json.accessors ?? [];

  let triangles = 0;
  let vertices = 0;
  let bounds: Bounds | null = null;
  let visits = 0;

  function addPrimitive(primitive: GltfPrimitive, world: Mat4): void {
    const position = accessors[primitive.attributes?.POSITION ?? -1];
    if (!position) return;

    const indexCount = primitive.indices === undefined ? undefined : accessors[primitive.indices]?.count;
    triangles += trianglesIn(primitive.mode ?? 4, indexCount ?? position.count);
    vertices += position.count;

    if (position.min?.length === 3 && position.max?.length === 3) {
      for (const x of [position.min[0], position.max[0]]) {
        for (const y of [position.min[1], position.max[1]]) {
          for (const z of [position.min[2], position.max[2]]) {
            const [wx, wy, wz] = transformPoint(world, x, y, z);
            bounds = bounds
              ? {
                  min: [Math.min(bounds.min[0], wx), Math.min(bounds.min[1], wy), Math.min(bounds.min[2], wz)],
                  max: [Math.max(bounds.max[0], wx), Math.max(bounds.max[1], wy), Math.max(bounds.max[2], wz)],
                }
              : { min: [wx, wy, wz], max: [wx, wy, wz] };
          }
        }
      }
    }
  }

  function visit(index: number, parent: Mat4, depth: number): void {
    const node = nodes[index];
    if (!node || depth > MAX_DEPTH || visits >= MAX_NODE_VISITS) return;
    visits += 1;

    const world = multiply(parent, localMatrix(node));
    if (node.mesh !== undefined) {
      for (const primitive of meshes[node.mesh]?.primitives ?? []) addPrimitive(primitive, world);
    }
    for (const child of node.children ?? []) visit(child, world, depth + 1);
  }

  for (const root of rootNodeIndices(json)) visit(root, IDENTITY, 0);

  return { triangles, vertices, bounds };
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
