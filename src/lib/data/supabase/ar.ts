import { parseArConfig } from "@/lib/ar/schema";
import { AppError } from "@/lib/errors";
import { storagePaths } from "@/lib/storage/paths";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type { ArModelInfo } from "@/types/domain";
import type { ArRepository } from "../types";
import type { StorageClient } from "./storage";

interface AssetArRow {
  id: string;
  project_id: string;
  ar_path: string | null;
}

/** Orphaned files are a cost problem, not a user-facing one: log, don't fail the operation. */
async function removeQuietly(storage: StorageClient, path: string): Promise<void> {
  try {
    await storage.remove("derived", [path]);
  } catch (error) {
    console.error("Could not delete an old AR file", error);
  }
}

export function createSupabaseAr(storage: StorageClient): ArRepository {
  const supabase = getBrowserSupabase();

  async function currentUserId(): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw toAppError(error);
    if (!data.session) throw new AppError("unauthorized", "Please sign in to continue.");
    return data.session.user.id;
  }

  async function fetchAsset(productId: string): Promise<AssetArRow | null> {
    const { data, error } = await supabase
      .from("model_assets")
      .select("id,project_id,ar_path")
      .eq("product_id", productId)
      .maybeSingle<AssetArRow>();
    if (error) throw toAppError(error);
    return data;
  }

  return {
    async getConfig(productId) {
      const { data, error } = await supabase
        .from("ar_configs")
        .select("configuration")
        .eq("product_id", productId)
        .maybeSingle<{ configuration: unknown }>();
      if (error) throw toAppError(error);
      // Re-validate on read: stored data may predate the current schema.
      return parseArConfig(data?.configuration);
    },

    async saveConfig(productId, config) {
      const validated = parseArConfig(config);
      const { data: product, error: productError } = await supabase
        .from("products")
        .select("project_id")
        .eq("id", productId)
        .maybeSingle<{ project_id: string }>();
      if (productError) throw toAppError(productError);
      if (!product) throw new AppError("not_found", "This product no longer exists.");

      const { error } = await supabase
        .from("ar_configs")
        .upsert(
          { project_id: product.project_id, product_id: productId, configuration: validated },
          { onConflict: "product_id" },
        );
      if (error) throw toAppError(error);
      return validated;
    },

    async saveModel(productId, glb, info, onProgress) {
      const userId = await currentUserId();
      const asset = await fetchAsset(productId);
      if (!asset) throw new AppError("not_found", "This product has no 3D model to build an AR file from.");

      const path = storagePaths.arModel({ userId, projectId: asset.project_id, productId }, crypto.randomUUID());
      await storage.upload("derived", path, glb, {
        contentType: "model/gltf-binary",
        // Leave a sliver for the database write.
        onProgress: onProgress && ((fraction) => onProgress(fraction * 0.95)),
      });

      const saved: ArModelInfo = { ...info, fileSize: glb.size, bakedAt: new Date().toISOString() };
      const { error } = await supabase
        .from("model_assets")
        .update({ ar_path: path, ar_info: saved })
        .eq("id", asset.id);
      if (error) {
        await removeQuietly(storage, path);
        throw toAppError(error);
      }

      // Only now is the previous AR file safe to delete.
      if (asset.ar_path) await removeQuietly(storage, asset.ar_path);
      onProgress?.(1);
      return saved;
    },

    async getModelUrl(productId) {
      const asset = await fetchAsset(productId);
      return asset?.ar_path ? storage.signedUrl("derived", asset.ar_path) : null;
    },

    async clearModel(productId) {
      const asset = await fetchAsset(productId);
      if (!asset?.ar_path) return;
      const { error } = await supabase.from("model_assets").update({ ar_path: null, ar_info: null }).eq("id", asset.id);
      if (error) throw toAppError(error);
      await removeQuietly(storage, asset.ar_path);
    },
  };
}
