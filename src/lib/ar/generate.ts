import type { DataBackend, UploadProgress } from "@/lib/data/types";
import { parseEditorConfig } from "@/lib/editor/schema";
import { AppError } from "@/lib/errors";
import type { ArModelInfo } from "@/types/domain";
import { bakeArModel, type BakeReport } from "./bake";
import { arSourceHash } from "./source-hash";

export type GenerateStage = "downloading" | "baking" | "uploading";

export interface GenerateResult {
  info: ArModelInfo;
  /** Edits that couldn't be applied (e.g. a material that no longer exists). Shown to the user. */
  skipped: BakeReport["skipped"];
}

interface GenerateOptions {
  backend: Pick<DataBackend, "products" | "appearances" | "ar">;
  productId: string;
  onStage?: (stage: GenerateStage) => void;
  onProgress?: UploadProgress;
  /** Reads a model URL into bytes. Injectable so tests don't need a network. */
  readBytes?: (url: string) => Promise<Uint8Array>;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new AppError("network", "Couldn't download the model to build the AR file. Please try again.");
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Builds the AR-ready GLB for a product from its ORIGINAL model plus the
 * saved size/material edits, and stores it. Always starts from the original,
 * so regenerating can never compound earlier edits.
 */
export async function generateArModel({
  backend,
  productId,
  onStage,
  onProgress,
  readBytes = fetchBytes,
}: GenerateOptions): Promise<GenerateResult> {
  const product = await backend.products.get(productId);
  if (!product?.model) throw new AppError("not_found", "This product has no 3D model to build an AR file from.");

  // What the user saved in the editor (defaults if they never opened it).
  const saved = await backend.appearances.get(productId);
  const { transform, materials } = parseEditorConfig(saved?.config);
  const { placement } = await backend.ar.getConfig(productId);

  onStage?.("downloading");
  const original = await readBytes(await backend.products.getModelUrl(productId));

  onStage?.("baking");
  const { glb, report } = bakeArModel({ glb: original, transform, materials, ground: placement === "floor" });
  const sourceHash = await arSourceHash(transform, materials, placement);

  onStage?.("uploading");
  const info = await backend.ar.saveModel(
    productId,
    new Blob([glb as BlobPart], { type: "model/gltf-binary" }),
    {
      sourceHash,
      edits: {
        materialsEdited: report.materialsEdited,
        partsHidden: report.partsHidden,
        transformApplied: report.transformApplied,
      },
      size: report.size,
      minY: report.minY,
      shift: report.shift,
    },
    onProgress,
  );

  return { info, skipped: report.skipped };
}
