import type { ArPlacement } from "./schema";
import type { MaterialOverride, TransformConfig } from "@/lib/editor/schema";

/** JSON with object keys sorted, so equal data always serialises identically. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Bump when the export itself changes, so older AR files are flagged as out of date. */
const HASH_VERSION = 2;

/**
 * Fingerprint of everything that changes the exported AR file: the size/placement
 * and material edits, and floor or wall (only floor products are put on the floor). Lighting and camera edits are deliberately excluded, because
 * they never affect the AR file.
 *
 * It does NOT include any record id. Replacing a model already discards its AR
 * file, so an existing AR file always belongs to the current model; and a duplicated
 * project gets new ids for the same data, which must not make its AR file look stale.
 */
export async function arSourceHash(
  transform: TransformConfig,
  materials: Record<string, MaterialOverride>,
  placement: ArPlacement,
): Promise<string> {
  const bytes = new TextEncoder().encode(stableStringify({ version: HASH_VERSION, transform, materials, placement }));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
