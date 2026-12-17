import { parseArConfig } from "@/lib/ar/schema";
import { AppError } from "@/lib/errors";
import { storagePaths } from "@/lib/storage/paths";
import type { ArModelInfo } from "@/types/domain";
import type { ArRepository } from "../types";
import { blobUrl, forgetBlobUrls, getDefaultBlobStore, type BlobStore } from "./blob-store";
import { findOwnedProduct, requireUserId } from "./guards";
import { blobKey } from "./project-content";
import { newId, readDb, updateDb } from "./store";

export function createLocalAr(blobs: BlobStore = getDefaultBlobStore()): ArRepository {
  return {
    async getConfig(productId) {
      const db = readDb();
      findOwnedProduct(db, productId);
      // Re-validate on read: stored data may predate the current schema.
      return parseArConfig(db.arConfigs.find((a) => a.productId === productId)?.config);
    },

    async saveConfig(productId, config) {
      return updateDb((db) => {
        const userId = requireUserId(db);
        const product = findOwnedProduct(db, productId);
        const validated = parseArConfig(config);
        const now = new Date().toISOString();

        const existing = db.arConfigs.find((a) => a.productId === productId);
        if (existing) {
          existing.config = validated;
          existing.updatedAt = now;
        } else {
          db.arConfigs.push({ userId, projectId: product.projectId, productId, config: validated, updatedAt: now });
        }
        return validated;
      });
    },

    async saveModel(productId, glb, info, onProgress) {
      const before = readDb();
      const userId = requireUserId(before);
      const product = findOwnedProduct(before, productId);
      if (!before.assets.some((a) => a.productId === productId)) {
        throw new AppError("not_found", "This product has no 3D model to build an AR file from.");
      }

      const key = blobKey("derived", storagePaths.arModel({ userId, projectId: product.projectId, productId }, newId()));
      await blobs.put(key, glb);
      onProgress?.(1);

      const saved: ArModelInfo = { ...info, fileSize: glb.size, bakedAt: new Date().toISOString() };
      let previousKey: string | null = null;
      try {
        updateDb((db) => {
          const asset = db.assets.find((a) => a.productId === productId);
          if (!asset) throw new AppError("not_found", "This product has no 3D model.");
          previousKey = asset.arKey;
          asset.arKey = key;
          asset.ar = saved;
        });
      } catch (error) {
        await blobs.remove([key]);
        throw error;
      }

      // Only now is the previous AR file safe to delete.
      if (previousKey) {
        forgetBlobUrls([previousKey]);
        await blobs.remove([previousKey]);
      }
      return saved;
    },

    async getModelUrl(productId) {
      const db = readDb();
      findOwnedProduct(db, productId);
      const asset = db.assets.find((a) => a.productId === productId);
      return blobUrl(blobs, asset?.arKey ?? null);
    },

    async clearModel(productId) {
      const removed = updateDb((db) => {
        findOwnedProduct(db, productId);
        const asset = db.assets.find((a) => a.productId === productId);
        const key = asset?.arKey ?? null;
        if (asset) {
          asset.arKey = null;
          asset.ar = null;
        }
        return key;
      });
      if (removed) {
        forgetBlobUrls([removed]);
        await blobs.remove([removed]);
      }
    },
  };
}
