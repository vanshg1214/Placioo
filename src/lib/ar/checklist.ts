import { MODEL_LIMITS, QUICK_LOOK_RISKY_EXTENSIONS, SCENE_VIEWER_RISKY_EXTENSIONS } from "@/lib/models/constants";
import { formatBytes, formatCompact, formatDimensions } from "@/lib/utils/format";
import type { ArModelInfo, ModelStats } from "@/types/domain";
import type { ArPlacement } from "./schema";

export type CheckStatus = "pass" | "warn" | "fail";

export interface CheckItem {
  id: string;
  status: CheckStatus;
  title: string;
  /** What was measured and, when not passing, exactly how to fix it. */
  detail: string;
}

export interface ChecklistInput {
  /** Statistics of the original upload (triangles, textures, glTF extensions). */
  stats: ModelStats;
  /** Details of the generated AR file, or null if none exists yet. */
  ar: ArModelInfo | null;
  /** Whether the AR file matches the current edits; ignored when `ar` is null. */
  upToDate: boolean;
  placement: ArPlacement;
  originalFileSize: number;
  /** Where the page is served from, for the "can a phone reach this?" check. */
  origin: { protocol: string; hostname: string };
}

// Real-world size limits, in metres. Outside "warn" is almost certainly a units mistake.
const SIZE_FAIL_MIN = 0.005;
const SIZE_WARN_MIN = 0.02;
const SIZE_WARN_MAX = 10;
const SIZE_FAIL_MAX = 50;

/** How far below/above the floor the lowest point may be before we call it floating or sunk. */
const FLOOR_TOLERANCE = 0.01;

const TRIANGLES_FAIL = 500_000;
const TEXTURE_FAIL = 4096;

const centimetres = (metres: number) => `${Math.abs(metres * 100).toFixed(1)} cm`;

/** The pre-flight list shown on the AR page: each item is something that makes AR look or load badly. */
export function buildArChecklist(input: ChecklistInput): CheckItem[] {
  const { stats, ar, upToDate, placement, originalFileSize, origin } = input;
  const items: CheckItem[] = [];

  // 1. The AR file exists and reflects the latest edits.
  if (!ar) {
    items.push({
      id: "model",
      status: "fail",
      title: "AR model generated",
      detail: "Not generated yet. Generate it so phones receive a file with your size and material edits baked in.",
    });
  } else if (!upToDate) {
    items.push({
      id: "model",
      status: "warn",
      title: "AR model up to date",
      detail: "You've changed the model's size or materials since it was generated. Regenerate so AR shows your latest edits.",
    });
  } else {
    items.push({ id: "model", status: "pass", title: "AR model up to date", detail: "It includes all your size and material edits." });
  }

  // 2. Real-world size: AR shows products at true size, so a units mistake is the most visible failure.
  const size = ar?.size ?? stats.size;
  if (!size) {
    items.push({ id: "size", status: "warn", title: "Real-world size", detail: "The size couldn't be measured from this model." });
  } else {
    const largest = Math.max(...size);
    const measured = `In AR this product is ${formatDimensions(size)}.`;
    if (largest < SIZE_FAIL_MIN || largest > SIZE_FAIL_MAX) {
      items.push({ id: "size", status: "fail", title: "Real-world size", detail: `${measured} That is almost certainly the wrong scale. Use “Resize to match the real product” in the editor.` });
    } else if (largest < SIZE_WARN_MIN || largest > SIZE_WARN_MAX) {
      items.push({ id: "size", status: "warn", title: "Real-world size", detail: `${measured} Double-check this matches the real product.` });
    } else {
      items.push({ id: "size", status: "pass", title: "Real-world size", detail: `${measured} Check it against the real product.` });
    }
  }

  // 3. Placement: AR anchors by the model's origin, so the base must sit on it.
  if (placement === "floor" && ar?.minY !== null && ar?.minY !== undefined) {
    const gap = ar.minY;
    if (Math.abs(gap) <= FLOOR_TOLERANCE) {
      items.push({ id: "floor", status: "pass", title: "Sits on the floor", detail: "The base of the product is on the floor level." });
    } else {
      items.push({
        id: "floor",
        status: "warn",
        title: "Sits on the floor",
        detail: `The lowest point is ${centimetres(gap)} ${gap > 0 ? "above" : "below"} the floor, so it would ${gap > 0 ? "hover" : "sink"} in AR. Use “Center & ground” in the editor, then regenerate.`,
      });
    }
  }

  // 4. Weight of the mesh.
  if (stats.triangles > TRIANGLES_FAIL) {
    items.push({ id: "triangles", status: "fail", title: "Detail level", detail: `${formatCompact(stats.triangles)} triangles is too heavy for phones. Simplify the model to under ${formatCompact(MODEL_LIMITS.recommendedTriangles)}.` });
  } else if (stats.triangles > MODEL_LIMITS.recommendedTriangles) {
    items.push({ id: "triangles", status: "warn", title: "Detail level", detail: `${formatCompact(stats.triangles)} triangles may be slow on older phones. Under ${formatCompact(MODEL_LIMITS.recommendedTriangles)} is ideal.` });
  } else {
    items.push({ id: "triangles", status: "pass", title: "Detail level", detail: `${formatCompact(stats.triangles)} triangles is comfortable for phones.` });
  }

  // 5. Texture memory.
  if (stats.maxTextureSize === null) {
    items.push({ id: "textures", status: "pass", title: "Texture size", detail: "No image textures to worry about." });
  } else if (stats.maxTextureSize > TEXTURE_FAIL) {
    items.push({ id: "textures", status: "fail", title: "Texture size", detail: `A ${stats.maxTextureSize}px texture can crash AR on phones. Downscale textures to ${MODEL_LIMITS.recommendedTextureSize}px.` });
  } else if (stats.maxTextureSize > MODEL_LIMITS.recommendedTextureSize) {
    items.push({ id: "textures", status: "warn", title: "Texture size", detail: `${stats.maxTextureSize}px textures use a lot of phone memory. ${MODEL_LIMITS.recommendedTextureSize}px is plenty for AR.` });
  } else {
    items.push({ id: "textures", status: "pass", title: "Texture size", detail: `Largest texture is ${stats.maxTextureSize}px.` });
  }

  // 6. Download size: customers open this over mobile data.
  const fileSize = ar?.fileSize ?? originalFileSize;
  if (fileSize > MODEL_LIMITS.maxFileBytes) {
    items.push({ id: "file", status: "fail", title: "Download size", detail: `${formatBytes(fileSize)} is too large for AR.` });
  } else if (fileSize > MODEL_LIMITS.recommendedFileBytes) {
    items.push({ id: "file", status: "warn", title: "Download size", detail: `${formatBytes(fileSize)} will be slow to open on mobile data. Under ${formatBytes(MODEL_LIMITS.recommendedFileBytes)} is ideal.` });
  } else {
    items.push({ id: "file", status: "pass", title: "Download size", detail: `${formatBytes(fileSize)} loads quickly.` });
  }

  // 7. iPhone fidelity: Quick Look is the most limited renderer.
  const risky = stats.extensionsUsed.filter((name) => name in QUICK_LOOK_RISKY_EXTENSIONS).map((name) => QUICK_LOOK_RISKY_EXTENSIONS[name]);
  items.push(
    risky.length > 0
      ? { id: "iphone", status: "warn", title: "iPhone material support", detail: `Uses ${risky.join(", ")}. These look right on Android and the web but may appear simplified in iPhone AR.` }
      : { id: "iphone", status: "pass", title: "iPhone material support", detail: "Only features iPhone AR handles well." },
  );

  // 8. Google's AR app downloads the file itself and may not read every kind of compression.
  const unreadable = stats.extensionsUsed.filter((name) => name in SCENE_VIEWER_RISKY_EXTENSIONS).map((name) => SCENE_VIEWER_RISKY_EXTENSIONS[name]);
  items.push(
    unreadable.length > 0
      ? { id: "android", status: "warn", title: "Android AR support", detail: `Uses ${unreadable.join(", ")}, which Google's AR app may not open. Export the model again without it, with JPG or PNG textures.` }
      : { id: "android", status: "pass", title: "Android AR support", detail: "Nothing in the file that Google's AR app is known to refuse." },
  );

  // 9. Can a phone actually reach this page?
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) || origin.hostname.endsWith(".localhost");
  if (local) {
    items.push({ id: "reach", status: "warn", title: "Reachable from a phone", detail: "This page is running on your computer (localhost), which phones can't open. Use your deployed site or a secure tunnel to test on a phone." });
  } else if (origin.protocol !== "https:") {
    items.push({ id: "reach", status: "fail", title: "Secure connection (HTTPS)", detail: "Phones refuse to start AR from an insecure address. Serve the site over HTTPS." });
  } else {
    items.push({ id: "reach", status: "pass", title: "Reachable from a phone", detail: "Served over HTTPS, so phones can open it." });
  }

  return items;
}

/** Overall verdict: AR is good to go when nothing failed. Warnings are advice. */
export function summariseChecklist(items: readonly CheckItem[]): { fails: number; warns: number; ready: boolean } {
  const fails = items.filter((item) => item.status === "fail").length;
  const warns = items.filter((item) => item.status === "warn").length;
  return { fails, warns, ready: fails === 0 };
}
