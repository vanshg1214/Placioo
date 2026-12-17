import type { ModelFormat, ModelStats, ValidationIssue } from "@/types/domain";
import { formatBytes, formatCompact } from "@/lib/utils/format";
import { analyzeGltf } from "./analyze";
import {
  MODEL_EXTENSIONS,
  MODEL_LIMITS,
  QUICK_LOOK_RISKY_EXTENSIONS,
  WIDELY_SUPPORTED_EXTENSIONS,
} from "./constants";
import { GlbFormatError, hasGlbMagic, parseGlb, type GltfJson } from "./glb";
import { GltfConversionError, gltfTextToGlb } from "./gltf-to-glb";

export interface InspectionResult {
  /** True when there are no error-severity issues; only then is `glb` set. */
  ok: boolean;
  issues: ValidationIssue[];
  /** Format the user uploaded (null if it could not be determined). */
  format: ModelFormat | null;
  stats: ModelStats | null;
  /** Normalised GLB bytes ready to store. Null whenever `ok` is false. */
  glb: Blob | null;
}

/** A File in the browser; any named Blob elsewhere (tests). */
export type NamedBlob = Blob & { readonly name: string };

function fail(issues: ValidationIssue[], format: ModelFormat | null = null, stats: ModelStats | null = null): InspectionResult {
  return { ok: false, issues, format, stats, glb: null };
}

const error = (code: string, message: string): ValidationIssue => ({ severity: "error", code, message });
const warning = (code: string, message: string): ValidationIssue => ({ severity: "warning", code, message });
const info = (code: string, message: string): ValidationIssue => ({ severity: "info", code, message });

function extensionOf(name: string): ModelFormat | null {
  const lower = name.toLowerCase();
  const match = MODEL_EXTENSIONS.find((ext) => lower.endsWith(ext));
  return match ? (match.slice(1) as ModelFormat) : null;
}

/** Checks that only touch the glTF JSON (no geometry measurement needed). */
function checkStructure(json: GltfJson, hasBinChunk: boolean, binLength: number): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (json.asset?.version !== "2.0") {
    issues.push(error("bad_asset_version", "This model isn't glTF 2.0. Re-export it as glTF 2.0 (GLB)."));
  }

  const external =
    (json.buffers ?? []).some((buffer) => buffer.uri && !buffer.uri.startsWith("data:")) ||
    (json.images ?? []).some((image) => image.uri && !image.uri.startsWith("data:"));
  if (external) {
    issues.push(
      error(
        "external_resources",
        "This model references separate files (textures or buffers) that aren't inside the GLB, so it would load without them. Re-export with everything embedded.",
      ),
    );
  }

  const declared = json.buffers?.[0];
  if (declared && !declared.uri) {
    if (!hasBinChunk) {
      issues.push(error("missing_bin", "This model's geometry data is missing from the file. Try exporting it again."));
    } else if (binLength < declared.byteLength) {
      issues.push(error("truncated_bin", "This model's geometry data is incomplete. The file may be damaged — try exporting it again."));
    }
  }

  const required = json.extensionsRequired ?? [];
  const unsupported = required.filter((name) => !WIDELY_SUPPORTED_EXTENSIONS.has(name));
  if (unsupported.length > 0) {
    issues.push(
      error(
        "unsupported_extension",
        `This model requires glTF features that AR and web viewers can't display (${unsupported.join(", ")}). Re-export without them.`,
      ),
    );
  }

  return issues;
}

/** Budget, scale and compatibility advice derived from the measured statistics. */
function checkBudgets(stats: ModelStats, fileBytes: number): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (stats.triangles === 0) {
    issues.push(error("no_geometry", "This file contains no 3D surfaces to display. Check that the model isn't empty or made of lines/points only."));
    return issues;
  }

  if (stats.triangles > MODEL_LIMITS.maxTriangles) {
    issues.push(
      error(
        "too_many_triangles",
        `This model has ${formatCompact(stats.triangles)} triangles — the limit is ${formatCompact(MODEL_LIMITS.maxTriangles)}. Decimate or retopologise it before uploading.`,
      ),
    );
  } else if (stats.triangles > MODEL_LIMITS.recommendedTriangles) {
    issues.push(
      warning(
        "heavy_triangles",
        `${formatCompact(stats.triangles)} triangles is heavy for phones. Aim for under ${formatCompact(MODEL_LIMITS.recommendedTriangles)} so AR opens quickly and stays smooth.`,
      ),
    );
  }

  if (stats.maxTextureSize !== null) {
    if (stats.maxTextureSize > MODEL_LIMITS.maxTextureSize) {
      issues.push(
        error(
          "texture_too_large",
          `A texture is ${stats.maxTextureSize}px wide — the limit is ${MODEL_LIMITS.maxTextureSize}px. Downscale textures to ${MODEL_LIMITS.recommendedTextureSize}px or less.`,
        ),
      );
    } else if (stats.maxTextureSize > MODEL_LIMITS.recommendedTextureSize) {
      issues.push(
        warning(
          "heavy_textures",
          `Textures up to ${stats.maxTextureSize}px use a lot of phone memory. ${MODEL_LIMITS.recommendedTextureSize}px is plenty for AR and loads much faster.`,
        ),
      );
    }
  }

  if (fileBytes > MODEL_LIMITS.recommendedFileBytes) {
    issues.push(
      warning(
        "heavy_file",
        `At ${formatBytes(fileBytes)}, this file will be slow to open in AR on mobile data. Under ${formatBytes(MODEL_LIMITS.recommendedFileBytes)} is ideal.`,
      ),
    );
  }

  if (stats.size) {
    const largest = Math.max(...stats.size);
    if (largest < MODEL_LIMITS.minRealisticSize || largest > MODEL_LIMITS.maxRealisticSize) {
      issues.push(
        warning(
          "suspicious_scale",
          `This model is ${largest.toPrecision(3)} m across — it was probably exported in the wrong units. AR shows models at real-world size, so check its scale.`,
        ),
      );
    }
  }

  if (stats.materials === 0) {
    issues.push(info("no_materials", "This model has no materials, so it will look flat grey. Add materials in your 3D tool, or adjust them later in the editor."));
  }

  const risky = stats.extensionsUsed
    .filter((name) => name in QUICK_LOOK_RISKY_EXTENSIONS)
    .map((name) => QUICK_LOOK_RISKY_EXTENSIONS[name]);
  if (risky.length > 0) {
    issues.push(
      info(
        "quick_look_fidelity",
        `Uses ${risky.join(", ")}. This looks right on the web and Android, but may appear simplified in iPhone AR (Quick Look).`,
      ),
    );
  }

  return issues;
}

/**
 * Validates a user-selected model file and normalises it to GLB.
 *
 * Runs entirely in the browser before anything is uploaded, so bad files are
 * rejected instantly with an explanation instead of failing mid-upload.
 */
export async function inspectModelFile(file: NamedBlob): Promise<InspectionResult> {
  const format = extensionOf(file.name);
  if (!format) {
    return fail([error("bad_extension", "Unsupported file type. Upload a .glb or .gltf file.")]);
  }
  if (file.size === 0) {
    return fail([error("empty_file", "This file is empty.")], format);
  }
  if (file.size > MODEL_LIMITS.maxFileBytes) {
    return fail(
      [error("file_too_large", `This file is ${formatBytes(file.size)}. The limit is ${formatBytes(MODEL_LIMITS.maxFileBytes)} — compress textures or simplify the mesh.`)],
      format,
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());

  let json: GltfJson;
  let bin: Uint8Array | null;
  let glbBytes: Uint8Array;

  try {
    if (format === "glb") {
      if (!hasGlbMagic(bytes) && bytes[0] === 0x7b /* "{" */) {
        return fail(
          [error("looks_like_gltf", "This looks like a .gltf (text) file that was renamed to .glb. Upload it with its original .gltf name.")],
          format,
        );
      }
      ({ json, bin } = parseGlb(bytes));
      glbBytes = bytes;
    } else {
      const converted = await gltfTextToGlb(new TextDecoder().decode(bytes));
      ({ json, bin, glb: glbBytes } = converted);
    }
  } catch (cause) {
    if (cause instanceof GlbFormatError || cause instanceof GltfConversionError) {
      return fail([error(cause instanceof GlbFormatError ? cause.code : "gltf_conversion", cause.message)], format);
    }
    return fail([error("unreadable", "This file couldn't be read. It may be damaged.")], format);
  }

  const structural = checkStructure(json, bin !== null, bin?.byteLength ?? 0);
  if (structural.some((issue) => issue.severity === "error")) return fail(structural, format);

  const stats = analyzeGltf(json, bin);
  const issues = [...structural, ...checkBudgets(stats, glbBytes.byteLength)];
  const ok = !issues.some((issue) => issue.severity === "error");

  return {
    ok,
    issues,
    format,
    stats,
    glb: ok ? new Blob([glbBytes as BlobPart], { type: "model/gltf-binary" }) : null,
  };
}
