import type { ModelUpload } from "@/lib/data";
import type { ValidationIssue } from "@/types/domain";
import { inspectModelFile, type NamedBlob } from "./inspect";
import { generateThumbnail } from "./thumbnail";

export type PrepareResult =
  | { ok: true; model: ModelUpload; issues: ValidationIssue[] }
  | { ok: false; issues: ValidationIssue[] };

/**
 * Validates a file and renders its thumbnail, producing everything a
 * repository needs. `onStage` lets the UI show what is happening.
 */
export async function prepareModel(
  file: NamedBlob,
  onStage?: (stage: "checking" | "rendering") => void,
): Promise<PrepareResult> {
  onStage?.("checking");
  const inspection = await inspectModelFile(file);

  if (!inspection.ok || !inspection.glb || !inspection.stats || !inspection.format) {
    return { ok: false, issues: inspection.issues };
  }

  onStage?.("rendering");
  const thumbnail = await generateThumbnail(inspection.glb);

  return {
    ok: true,
    issues: inspection.issues,
    model: {
      glb: inspection.glb,
      fileName: file.name,
      format: inspection.format,
      stats: inspection.stats,
      issues: inspection.issues,
      thumbnail,
    },
  };
}
