/**
 * Minimal, dependency-free reader/writer for the GLB container (glTF 2.0).
 *
 * Layout: 12-byte header, then chunks of [length u32][type u32][data].
 * The first chunk is JSON; an optional second chunk is the binary buffer.
 * Spec: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#glb-file-format-specification
 */

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"
const CHUNK_BIN = 0x004e4942; // "BIN\0"
const HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;

/** Loose shape of the glTF JSON; only the parts we read are typed. */
export interface GltfJson {
  asset?: { version?: string; generator?: string };
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: GltfNode[];
  meshes?: Array<{ primitives?: GltfPrimitive[] }>;
  materials?: unknown[];
  textures?: Array<{ source?: number; extensions?: Record<string, { source?: number }> }>;
  images?: Array<{ uri?: string; bufferView?: number; mimeType?: string }>;
  accessors?: GltfAccessor[];
  bufferViews?: Array<{ buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; extensions?: Record<string, unknown> }>;
  buffers?: Array<{ uri?: string; byteLength: number }>;
  animations?: unknown[];
  skins?: unknown[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

export interface GltfNode {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

export interface GltfPrimitive {
  mode?: number;
  indices?: number;
  attributes?: Record<string, number>;
  extensions?: Record<string, unknown>;
}

export interface GltfAccessor {
  count: number;
  min?: number[];
  max?: number[];
  componentType?: number;
  normalized?: boolean;
  bufferView?: number;
  byteOffset?: number;
  sparse?: unknown;
}

export interface ParsedGlb {
  json: GltfJson;
  /** Binary chunk, or null when the file has none. */
  bin: Uint8Array | null;
}

export class GlbFormatError extends Error {
  constructor(
    readonly code: "too_small" | "bad_magic" | "bad_version" | "bad_length" | "bad_chunk" | "bad_json",
    message: string,
  ) {
    super(message);
    this.name = "GlbFormatError";
  }
}

/** True when the first four bytes spell "glTF". Cheap check before full parsing. */
export function hasGlbMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true) === GLB_MAGIC;
}

/** Parses and structurally validates a GLB. Throws `GlbFormatError` on any violation. */
export function parseGlb(bytes: Uint8Array): ParsedGlb {
  if (bytes.byteLength < HEADER_BYTES + CHUNK_HEADER_BYTES) {
    throw new GlbFormatError("too_small", "This file is too small to be a valid 3D model.");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (view.getUint32(0, true) !== GLB_MAGIC) {
    throw new GlbFormatError(
      "bad_magic",
      "This isn't a GLB file. Its contents don't match the format, even if the name ends in .glb.",
    );
  }

  const version = view.getUint32(4, true);
  if (version !== 2) {
    throw new GlbFormatError(
      "bad_version",
      `Only glTF 2.0 is supported (this file is version ${version}). Re-export it as glTF 2.0.`,
    );
  }

  const declaredLength = view.getUint32(8, true);
  if (declaredLength > bytes.byteLength) {
    throw new GlbFormatError(
      "bad_length",
      "This file looks truncated — the upload may have been cut short. Try exporting it again.",
    );
  }

  let json: GltfJson | null = null;
  let bin: Uint8Array | null = null;
  let offset = HEADER_BYTES;

  while (offset + CHUNK_HEADER_BYTES <= declaredLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const start = offset + CHUNK_HEADER_BYTES;
    const end = start + chunkLength;

    if (end > declaredLength) {
      throw new GlbFormatError("bad_chunk", "This file is corrupted (a data block runs past the end).");
    }

    if (chunkType === CHUNK_JSON && json === null) {
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start, end));
        json = JSON.parse(text) as GltfJson;
      } catch {
        throw new GlbFormatError("bad_json", "This file's scene description is damaged and can't be read.");
      }
    } else if (chunkType === CHUNK_BIN && bin === null) {
      bin = bytes.subarray(start, end);
    }
    // Unknown chunk types must be ignored per spec.

    offset = end;
  }

  if (json === null || typeof json !== "object") {
    throw new GlbFormatError("bad_json", "This file has no readable scene description.");
  }

  return { json, bin };
}

function padTo4(length: number): number {
  return (4 - (length % 4)) % 4;
}

/** Serialises glTF JSON plus an optional binary buffer into a GLB. */
export function buildGlb(json: GltfJson, bin: Uint8Array | null): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPadded = jsonBytes.byteLength + padTo4(jsonBytes.byteLength);
  const binPadded = bin ? bin.byteLength + padTo4(bin.byteLength) : 0;

  const total =
    HEADER_BYTES +
    CHUNK_HEADER_BYTES +
    jsonPadded +
    (bin ? CHUNK_HEADER_BYTES + binPadded : 0);

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);

  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);

  let offset = HEADER_BYTES;
  view.setUint32(offset, jsonPadded, true);
  view.setUint32(offset + 4, CHUNK_JSON, true);
  out.set(jsonBytes, offset + CHUNK_HEADER_BYTES);
  out.fill(0x20, offset + CHUNK_HEADER_BYTES + jsonBytes.byteLength, offset + CHUNK_HEADER_BYTES + jsonPadded); // pad JSON with spaces
  offset += CHUNK_HEADER_BYTES + jsonPadded;

  if (bin) {
    view.setUint32(offset, binPadded, true);
    view.setUint32(offset + 4, CHUNK_BIN, true);
    out.set(bin, offset + CHUNK_HEADER_BYTES);
    // BIN padding stays 0x00 (Uint8Array default).
  }

  return out;
}
