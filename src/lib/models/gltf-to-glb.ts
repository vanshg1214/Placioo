import { buildGlb, type GltfJson } from "./glb";

export class GltfConversionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GltfConversionError";
  }
}

const DATA_URI = /^data:/i;

/**
 * Packs a self-contained `.gltf` (JSON with its data embedded as base64
 * data URIs) into a single GLB. Files that reference separate `.bin` or
 * texture files cannot be converted from a single upload and are rejected
 * with instructions, instead of silently producing a model with missing parts.
 */
export async function gltfTextToGlb(text: string): Promise<{ json: GltfJson; glb: Uint8Array; bin: Uint8Array | null }> {
  let json: GltfJson;
  try {
    json = JSON.parse(text) as GltfJson;
  } catch {
    throw new GltfConversionError("This .gltf file isn't valid JSON, so it can't be read.");
  }
  if (typeof json !== "object" || json === null) {
    throw new GltfConversionError("This .gltf file is empty or malformed.");
  }

  const external =
    (json.buffers ?? []).some((buffer) => buffer.uri && !DATA_URI.test(buffer.uri)) ||
    (json.images ?? []).some((image) => image.uri && !DATA_URI.test(image.uri));
  if (external) {
    throw new GltfConversionError(
      "This .gltf points to separate files (.bin or textures) that can't be uploaded alone. Export it as a single .glb, or as a glTF with everything embedded.",
    );
  }

  const buffers = json.buffers ?? [];
  if (buffers.length > 1) {
    throw new GltfConversionError(
      "This .gltf uses several data buffers. Export it as a single .glb instead.",
    );
  }

  let bin: Uint8Array | null = null;
  if (buffers.length === 1) {
    const uri = buffers[0].uri;
    if (!uri) throw new GltfConversionError("This .gltf has a data buffer with no content.");
    bin = new Uint8Array(await (await fetch(uri)).arrayBuffer());
    // In a GLB the first buffer is the BIN chunk and carries no uri.
    json = { ...json, buffers: [{ byteLength: bin.byteLength }] };
  }

  return { json, bin, glb: buildGlb(json, bin) };
}
