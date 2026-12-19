import { AppError } from "@/lib/errors";
import { IMAGE_LIMITS } from "@/lib/models/constants";
import { imageExtension, storagePaths } from "@/lib/storage/paths";
import { uniqueSlug } from "@/lib/utils/slug";
import type { ModelAsset, Product, ProductImage } from "@/types/domain";
import type { ModelUpload, ProductRepository } from "../types";
import { blobUrl, forgetBlobUrls, getDefaultBlobStore, type BlobStore } from "./blob-store";
import { brandProductSlugs, findOwnedProduct, findOwnedProject, requireUserId } from "./guards";
import { blobKey } from "./project-content";
import {
  newId,
  readDb,
  updateDb,
  type LocalAssetRecord,
  type LocalDatabase,
  type LocalProductRecord,
} from "./store";

/** Strips local-only bookkeeping fields from an asset record. */
function toModelAsset(record: LocalAssetRecord): ModelAsset {
  return {
    id: record.id,
    productId: record.productId,
    projectId: record.projectId,
    format: record.format,
    fileName: record.fileName,
    fileSize: record.fileSize,
    stats: record.stats,
    issues: record.issues,
    ar: record.ar,
    createdAt: record.createdAt,
  };
}

function assertCategoryInProject(
  db: LocalDatabase,
  categoryId: string | null | undefined,
  projectId: string,
): void {
  if (!categoryId) return;
  if (!db.categories.some((c) => c.id === categoryId && c.projectId === projectId)) {
    throw new AppError("not_found", "That category no longer exists.");
  }
}

export function createLocalProducts(blobs: BlobStore = getDefaultBlobStore()): ProductRepository {
  async function present(db: LocalDatabase, record: LocalProductRecord): Promise<Product> {
    const asset = db.assets.find((candidate) => candidate.productId === record.id);
    return {
      id: record.id,
      projectId: record.projectId,
      categoryId: record.categoryId,
      name: record.name,
      slug: record.slug,
      description: record.description,
      price: record.price,
      currency: record.currency,
      status: record.status,
      arEnabled: record.arEnabled,
      metadata: record.metadata ?? {},
      thumbnailUrl: await blobUrl(blobs, record.thumbnailKey),
      model: asset ? toModelAsset(asset) : null,
      imageCount: db.images.filter((image) => image.productId === record.id).length,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  async function storeModel(
    scope: { userId: string; projectId: string; productId: string },
    model: ModelUpload,
    onProgress?: (fraction: number) => void,
  ) {
    const modelKey = blobKey("originals", storagePaths.model(scope, newId()));
    const thumbnailKey = model.thumbnail
      ? blobKey("derived", storagePaths.thumbnail(scope, imageExtension(model.thumbnail.type) ?? "webp"))
      : null;

    await blobs.put(modelKey, model.glb);
    onProgress?.(0.9);
    if (thumbnailKey && model.thumbnail) {
      // An overwritten thumbnail must not keep serving the previous image.
      forgetBlobUrls([thumbnailKey]);
      await blobs.put(thumbnailKey, model.thumbnail);
    }
    onProgress?.(1);
    return { modelKey, thumbnailKey };
  }

  async function getPresented(id: string): Promise<Product> {
    const db = readDb();
    const record = findOwnedProduct(db, id);
    return present(db, record);
  }

  return {
    async list(projectId) {
      const db = readDb();
      const userId = requireUserId(db);
      findOwnedProject(db, projectId);
      const records = db.products
        .filter((p) => p.projectId === projectId && p.userId === userId)
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
      return Promise.all(records.map((record) => present(db, record)));
    },

    async get(id) {
      const db = readDb();
      const userId = requireUserId(db);
      const record = db.products.find((p) => p.id === id && p.userId === userId);
      return record ? present(db, record) : null;
    },

    async create({ projectId, name, categoryId = null }, model, onProgress) {
      const db = readDb();
      const userId = requireUserId(db);
      findOwnedProject(db, projectId);
      assertCategoryInProject(db, categoryId, projectId);

      const productId = newId();
      const scope = { userId, projectId, productId };
      const { modelKey, thumbnailKey } = await storeModel(scope, model, onProgress);

      try {
        updateDb((fresh) => {
          // Product links are /p/<brand>/<product>, so the address must be free in the whole brand.
          const brandId = fresh.projects.find((p) => p.id === projectId)?.brandId;
          const taken = brandId
            ? brandProductSlugs(fresh, brandId)
            : new Set(fresh.products.filter((p) => p.projectId === projectId).map((p) => p.slug));
          const now = new Date().toISOString();

          fresh.products.push({
            id: productId,
            userId,
            projectId,
            categoryId,
            name,
            slug: uniqueSlug(name, taken, "product"),
            description: "",
            price: null,
            currency: "USD",
            status: "draft",
            arEnabled: true,
            metadata: {},
            thumbnailKey,
            createdAt: now,
            updatedAt: now,
          });
          fresh.assets.push({
            id: newId(),
            userId,
            projectId,
            productId,
            modelKey,
            format: model.format,
            fileName: model.fileName,
            fileSize: model.glb.size,
            stats: model.stats,
            issues: model.issues,
            ar: null,
            arKey: null,
            createdAt: now,
          });
          const project = fresh.projects.find((p) => p.id === projectId);
          if (project) project.updatedAt = now;
        });
      } catch (error) {
        // Don't leave orphaned files behind if the record couldn't be saved.
        await blobs.remove([modelKey, ...(thumbnailKey ? [thumbnailKey] : [])]);
        throw error;
      }
      return getPresented(productId);
    },

    async update(id, input) {
      updateDb((db) => {
        const product = findOwnedProduct(db, id);
        if (input.categoryId !== undefined) assertCategoryInProject(db, input.categoryId, product.projectId);

        if (input.name !== undefined) product.name = input.name;
        if (input.description !== undefined) product.description = input.description;
        if (input.categoryId !== undefined) product.categoryId = input.categoryId;
        if (input.price !== undefined) product.price = input.price;
        if (input.currency !== undefined) product.currency = input.currency;
        if (input.status !== undefined) product.status = input.status;
        if (input.arEnabled !== undefined) product.arEnabled = input.arEnabled;
        if (input.metadata !== undefined) product.metadata = { ...input.metadata };
        product.updatedAt = new Date().toISOString();
      });
      return getPresented(id);
    },

    async replaceModel(id, model, onProgress) {
      const before = readDb();
      const userId = requireUserId(before);
      const product = findOwnedProduct(before, id);
      const scope = { userId, projectId: product.projectId, productId: id };

      const { modelKey, thumbnailKey } = await storeModel(scope, model, onProgress);

      // Files the product no longer needs once the swap succeeds (the old model and its AR file).
      const stale: string[] = [];
      try {
        updateDb((db) => {
          const current = findOwnedProduct(db, id);
          const existing = db.assets.find((a) => a.productId === id);
          const now = new Date().toISOString();
          const fields = {
            modelKey,
            format: model.format,
            fileName: model.fileName,
            fileSize: model.glb.size,
            stats: model.stats,
            issues: model.issues,
            // The AR file was built from the old model, so it no longer applies.
            ar: null,
            arKey: null,
            createdAt: now,
          };

          if (existing) {
            stale.push(existing.modelKey);
            if (existing.arKey) stale.push(existing.arKey);
            Object.assign(existing, fields);
          } else {
            db.assets.push({ id: newId(), userId, projectId: current.projectId, productId: id, ...fields });
          }
          if (thumbnailKey) current.thumbnailKey = thumbnailKey;
          current.updatedAt = now;
        });
      } catch (error) {
        await blobs.remove([modelKey]);
        throw error;
      }

      if (stale.length > 0) {
        forgetBlobUrls(stale);
        await blobs.remove(stale);
      }
      return getPresented(id);
    },

    async remove(id) {
      const keys = updateDb((db) => {
        const product = findOwnedProduct(db, id);
        const collected = [
          ...(product.thumbnailKey ? [product.thumbnailKey] : []),
          ...db.assets.filter((a) => a.productId === id).flatMap((a) => (a.arKey ? [a.modelKey, a.arKey] : [a.modelKey])),
          ...db.images.filter((i) => i.productId === id).map((i) => i.key),
        ];
        db.products = db.products.filter((p) => p.id !== id);
        db.assets = db.assets.filter((a) => a.productId !== id);
        db.images = db.images.filter((i) => i.productId !== id);
        db.appearances = db.appearances.filter((a) => a.productId !== id);
        db.arConfigs = db.arConfigs.filter((a) => a.productId !== id);
        return collected;
      });
      forgetBlobUrls(keys);
      await blobs.remove(keys);
    },

    async getModelUrl(id) {
      const db = readDb();
      findOwnedProduct(db, id);
      const asset = db.assets.find((a) => a.productId === id);
      const url = await blobUrl(blobs, asset?.modelKey ?? null);
      if (!url) throw new AppError("not_found", "This product has no 3D model.");
      return url;
    },

    async listImages(productId) {
      const db = readDb();
      findOwnedProduct(db, productId);
      const records = db.images
        .filter((i) => i.productId === productId)
        .toSorted((a, b) => a.sortOrder - b.sortOrder);

      const images = await Promise.all(
        records.map(async (record): Promise<ProductImage | null> => {
          const url = await blobUrl(blobs, record.key);
          return url ? { id: record.id, productId, url, alt: record.alt, sortOrder: record.sortOrder } : null;
        }),
      );
      return images.filter((image): image is ProductImage => image !== null);
    },

    async addImage(productId, file) {
      const extension = imageExtension(file.type);
      if (!extension) throw new AppError("unknown", "Use a JPG, PNG or WebP image.");
      if (file.size > IMAGE_LIMITS.maxFileBytes) {
        throw new AppError("unknown", "That image is over 5 MB. Choose a smaller one.");
      }

      const db = readDb();
      const userId = requireUserId(db);
      const product = findOwnedProduct(db, productId);
      if (db.images.filter((i) => i.productId === productId).length >= IMAGE_LIMITS.maxPerProduct) {
        throw new AppError("limit_reached", `A product can have up to ${IMAGE_LIMITS.maxPerProduct} images.`);
      }

      const id = newId();
      const key = blobKey(
        "originals",
        storagePaths.image({ userId, projectId: product.projectId, productId }, id, extension),
      );
      await blobs.put(key, file);

      const sortOrder = updateDb((fresh) => {
        const siblings = fresh.images.filter((i) => i.productId === productId);
        const next = Math.max(-1, ...siblings.map((i) => i.sortOrder)) + 1;
        fresh.images.push({ id, userId, projectId: product.projectId, productId, key, alt: "", sortOrder: next });
        return next;
      });

      return { id, productId, url: (await blobUrl(blobs, key)) ?? "", alt: "", sortOrder };
    },

    async removeImage(imageId) {
      const key = updateDb((db) => {
        const userId = requireUserId(db);
        const image = db.images.find((i) => i.id === imageId && i.userId === userId);
        if (!image) throw new AppError("not_found", "This image no longer exists.");
        db.images = db.images.filter((i) => i.id !== imageId);
        return image.key;
      });
      forgetBlobUrls([key]);
      await blobs.remove([key]);
    },
  };
}
