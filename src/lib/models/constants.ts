/**
 * Upload limits and quality budgets for 3D models.
 *
 * "MAX" values block the upload. "RECOMMENDED" values only produce a warning:
 * AR viewers load the whole file over mobile networks, so size and texture
 * resolution directly decide whether an experience feels instant or broken.
 */
export const MODEL_LIMITS = {
  /** Hard cap; also the Supabase Storage free-plan object limit. */
  maxFileBytes: 50 * 1024 * 1024,
  recommendedFileBytes: 15 * 1024 * 1024,

  maxTriangles: 1_000_000,
  recommendedTriangles: 100_000,

  maxTextureSize: 8192,
  recommendedTextureSize: 2048,

  /** Sizes outside this range (metres) usually mean the model uses the wrong units. */
  minRealisticSize: 0.01,
  maxRealisticSize: 50,
} as const;

export const MODEL_EXTENSIONS = [".glb", ".gltf"] as const;

/** Only used for an early, friendly check; magic bytes are the real test. */
export const MODEL_ACCEPT = ".glb,.gltf,model/gltf-binary,model/gltf+json";

export const IMAGE_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024,
  accept: "image/jpeg,image/png,image/webp",
  mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  maxPerProduct: 8,
} as const;

/**
 * glTF extensions that look noticeably different — or are dropped — when a
 * model is converted for iOS AR Quick Look (USDZ). Flagged as advice only.
 */
export const QUICK_LOOK_RISKY_EXTENSIONS: Readonly<Record<string, string>> = {
  KHR_materials_transmission: "glass-like transparency",
  KHR_materials_volume: "volumetric glass",
  KHR_materials_clearcoat: "clear-coat finish",
  KHR_materials_sheen: "fabric sheen",
  KHR_materials_iridescence: "iridescence",
  KHR_materials_anisotropy: "anisotropic highlights",
  KHR_draco_mesh_compression: "Draco compression",
  KHR_texture_basisu: "KTX2 textures",
  EXT_meshopt_compression: "meshopt compression",
};

/** Extensions every modern viewer (model-viewer, Scene Viewer) understands. */
export const WIDELY_SUPPORTED_EXTENSIONS: ReadonlySet<string> = new Set([
  "KHR_materials_unlit",
  "KHR_materials_emissive_strength",
  "KHR_materials_ior",
  "KHR_materials_specular",
  "KHR_materials_transmission",
  "KHR_materials_volume",
  "KHR_materials_clearcoat",
  "KHR_materials_sheen",
  "KHR_materials_iridescence",
  "KHR_materials_anisotropy",
  "KHR_materials_pbrSpecularGlossiness",
  "KHR_texture_transform",
  "KHR_mesh_quantization",
  "KHR_lights_punctual",
  "KHR_draco_mesh_compression",
  "KHR_texture_basisu",
  "EXT_meshopt_compression",
  "EXT_texture_webp",
]);

/** Compression that Google's Scene Viewer (Android AR) may not read. */
export const SCENE_VIEWER_RISKY_EXTENSIONS: Record<string, string> = {
  EXT_meshopt_compression: "meshopt compression",
  KHR_texture_basisu: "KTX2 textures",
  EXT_texture_webp: "WebP textures",
};
