import type { SupabaseClient } from "@supabase/supabase-js";

import { AppError } from "@/lib/errors";
import { IMAGE_LIMITS } from "@/lib/models/constants";
import { sanitizeMetadata } from "@/lib/schemas/product";
import { imageExtension, storagePaths, type Bucket } from "@/lib/storage/paths";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type {
  ArModelInfo,
  ModelAsset,
  ModelFormat,
  ModelStats,
  Product,
  ProductImage,
  ProductStatus,
  ValidationIssue,
} from "@/types/domain";
import type { ModelUpload, ProductRepository } from "../types";
import type { StorageClient } from "./storage";

interface AssetRow {
  id: string;
  project_id: string;
  product_id: string;
  original_path: string;
  format: ModelFormat;
  file_name: string;
  file_size: number;
  stats: ModelStats;
  issues: ValidationIssue[];
  ar_path: string | null;
  ar_info: ArModelInfo | null;
  created_at: string;
}

interface ProductRow {
  id: string;
  project_id: string;
  category_id: string | null;
  name: string;
  slug: string;
  description: string;
  price: number | string | null;
  currency: string;
  thumbnail_path: string | null;
  status: ProductStatus;
  ar_enabled: boolean;
  metadata: unknown;
  created_at: string;
  updated_at: string;
  // PostgREST returns an object for one-to-one relations and an array otherwise.
  model_assets: AssetRow | AssetRow[] | null;
  product_images: Array<{ count: number }> | null;
}

interface ImageRow {
  id: string;
  product_id: string;
  path: string;
  alt: string;
  sort_order: number;
}

const ASSET_COLUMNS =
  "id,project_id,product_id,original_path,format,file_name,file_size,stats,issues,ar_path,ar_info,created_at";
const PRODUCT_SELECT = `id,project_id,category_id,name,slug,description,price,currency,thumbnail_path,status,ar_enabled,metadata,created_at,updated_at,model_assets(${ASSET_COLUMNS}),product_images(count)`;

function firstAsset(row: ProductRow): AssetRow | null {
  const value = row.model_assets;
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function toModelAsset(row: AssetRow): ModelAsset {
  return {
    id: row.id,
    productId: row.product_id,
    projectId: row.project_id,
    format: row.format,
    fileName: row.file_name,
    fileSize: Number(row.file_size),
    stats: row.stats,
    issues: row.issues,
    ar: row.ar_info ?? null,
    createdAt: row.created_at,
  };
}

function toProduct(row: ProductRow, thumbnailUrl: string | null): Product {
  const asset = firstAsset(row);
  return {
    id: row.id,
    projectId: row.project_id,
    categoryId: row.category_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    price: row.price === null ? null : Number(row.price),
    currency: row.currency,
    status: row.status,
    arEnabled: row.ar_enabled,
    metadata: sanitizeMetadata(row.metadata),
    thumbnailUrl,
    model: asset ? toModelAsset(asset) : null,
    imageCount: row.product_images?.[0]?.count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function currentUserId(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw toAppError(error);
  if (!data.session) throw new AppError("unauthorized", "Please sign in to continue.");
  return data.session.user.id;
}

/** Orphaned files are a cost problem, not a user-facing one: log, don't fail the operation. */
async function removeQuietly(storage: StorageClient, bucket: Bucket, paths: string[]): Promise<void> {
  try {
    await storage.remove(bucket, paths);
  } catch (error) {
    console.error(`Could not delete ${paths.length} file(s) from "${bucket}"`, error);
  }
}

export function createSupabaseProducts(storage: StorageClient): ProductRepository {
  const supabase = getBrowserSupabase();

  async function withThumbnails(rows: ProductRow[]): Promise<Product[]> {
    const paths = rows.flatMap((row) => (row.thumbnail_path ? [row.thumbnail_path] : []));
    const urls = await storage.signedUrls("derived", paths);
    return rows.map((row) => toProduct(row, row.thumbnail_path ? (urls.get(row.thumbnail_path) ?? null) : null));
  }

  async function fetchRow(id: string): Promise<ProductRow | null> {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("id", id)
      .maybeSingle<ProductRow>();
    if (error) throw toAppError(error);
    return data;
  }

  async function requireRow(id: string): Promise<ProductRow> {
    const row = await fetchRow(id);
    if (!row) throw new AppError("not_found", "This product no longer exists.");
    return row;
  }

  async function requireProduct(id: string): Promise<Product> {
    return (await withThumbnails([await requireRow(id)]))[0];
  }

  /** Uploads the model (and thumbnail) and returns what was written, for rollback. */
  async function uploadModel(
    scope: { userId: string; projectId: string; productId: string },
    model: ModelUpload,
    onProgress: ((fraction: number) => void) | undefined,
  ) {
    const modelPath = storagePaths.model(scope, crypto.randomUUID());
    await storage.upload("originals", modelPath, model.glb, {
      contentType: "model/gltf-binary",
      // Leave a sliver for the thumbnail and the database write.
      onProgress: onProgress && ((fraction) => onProgress(fraction * 0.95)),
    });

    let thumbnailPath: string | null = null;
    if (model.thumbnail) {
      const path = storagePaths.thumbnail(scope, imageExtension(model.thumbnail.type) ?? "webp");
      try {
        await storage.upload("derived", path, model.thumbnail, {
          contentType: model.thumbnail.type || "image/webp",
          upsert: true,
        });
        thumbnailPath = path;
      } catch (error) {
        // A missing preview image must never block saving the model itself.
        console.warn("Thumbnail upload failed; continuing without it", error);
      }
    }
    return { modelPath, thumbnailPath };
  }

  function assetFields(model: ModelUpload, modelPath: string) {
    return {
      original_path: modelPath,
      format: model.format,
      file_name: model.fileName,
      file_size: model.glb.size,
      stats: model.stats,
      issues: model.issues,
      // The AR file was built from the previous model, so it no longer applies.
      ar_path: null,
      ar_info: null,
    };
  }

  return {
    async list(projectId) {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("project_id", projectId)
        .order("created_at", { ascending: false })
        .returns<ProductRow[]>();
      if (error) throw toAppError(error);
      return withThumbnails(data);
    },

    async get(id) {
      const row = await fetchRow(id);
      return row ? (await withThumbnails([row]))[0] : null;
    },

    async create({ projectId, name, categoryId = null }, model, onProgress) {
      const userId = await currentUserId(supabase);
      const productId = crypto.randomUUID();
      const scope = { userId, projectId, productId };

      let uploaded: { modelPath: string; thumbnailPath: string | null } | null = null;
      let productInserted = false;

      try {
        uploaded = await uploadModel(scope, model, onProgress);

        const { error: productError } = await supabase.from("products").insert({
          id: productId,
          project_id: projectId,
          category_id: categoryId,
          name,
          thumbnail_path: uploaded.thumbnailPath,
        });
        if (productError) throw toAppError(productError);
        productInserted = true;

        const { error: assetError } = await supabase.from("model_assets").insert({
          project_id: projectId,
          product_id: productId,
          ...assetFields(model, uploaded.modelPath),
        });
        if (assetError) throw toAppError(assetError);

        onProgress?.(1);
        return await requireProduct(productId);
      } catch (error) {
        // Roll back so a failed upload leaves nothing behind.
        if (productInserted) await supabase.from("products").delete().eq("id", productId);
        if (uploaded) {
          await removeQuietly(storage, "originals", [uploaded.modelPath]);
          if (uploaded.thumbnailPath) await removeQuietly(storage, "derived", [uploaded.thumbnailPath]);
        }
        throw toAppError(error);
      }
    },

    async update(id, input) {
      const { error } = await supabase
        .from("products")
        .update({
          ...(input.name !== undefined && { name: input.name }),
          ...(input.description !== undefined && { description: input.description }),
          ...(input.categoryId !== undefined && { category_id: input.categoryId }),
          ...(input.price !== undefined && { price: input.price }),
          ...(input.currency !== undefined && { currency: input.currency }),
          ...(input.status !== undefined && { status: input.status }),
          ...(input.arEnabled !== undefined && { ar_enabled: input.arEnabled }),
          ...(input.metadata !== undefined && { metadata: input.metadata }),
        })
        .eq("id", id);
      if (error) throw toAppError(error);
      return requireProduct(id);
    },

    async replaceModel(id, model, onProgress) {
      const userId = await currentUserId(supabase);
      const row = await requireRow(id);
      const previous = firstAsset(row);
      const scope = { userId, projectId: row.project_id, productId: id };

      const uploaded = await uploadModel(scope, model, onProgress);

      try {
        const fields = assetFields(model, uploaded.modelPath);
        const { error: assetError } = previous
          ? await supabase.from("model_assets").update({ ...fields, created_at: new Date().toISOString() }).eq("id", previous.id)
          : await supabase.from("model_assets").insert({ project_id: row.project_id, product_id: id, ...fields });
        if (assetError) throw toAppError(assetError);

        if (uploaded.thumbnailPath) {
          const { error: productError } = await supabase
            .from("products")
            .update({ thumbnail_path: uploaded.thumbnailPath })
            .eq("id", id);
          if (productError) throw toAppError(productError);
        }
      } catch (error) {
        await removeQuietly(storage, "originals", [uploaded.modelPath]);
        throw toAppError(error);
      }

      // Only now is it safe to delete what the product used before.
      if (previous) await removeQuietly(storage, "originals", [previous.original_path]);
      if (previous?.ar_path) await removeQuietly(storage, "derived", [previous.ar_path]);
      if (uploaded.thumbnailPath && row.thumbnail_path && row.thumbnail_path !== uploaded.thumbnailPath) {
        await removeQuietly(storage, "derived", [row.thumbnail_path]);
      }
      onProgress?.(1);
      return requireProduct(id);
    },

    async remove(id) {
      const row = await requireRow(id);
      const asset = firstAsset(row);

      const { data: images, error: imagesError } = await supabase
        .from("product_images")
        .select("path")
        .eq("product_id", id)
        .returns<Array<{ path: string }>>();
      if (imagesError) throw toAppError(imagesError);

      const { error } = await supabase.from("products").delete().eq("id", id);
      if (error) throw toAppError(error);

      // Rows are gone (cascade); now delete the files they pointed to.
      await removeQuietly(storage, "originals", [
        ...(asset ? [asset.original_path] : []),
        ...images.map((image) => image.path),
      ]);
      await removeQuietly(storage, "derived", [
        ...(row.thumbnail_path ? [row.thumbnail_path] : []),
        ...(asset?.ar_path ? [asset.ar_path] : []),
      ]);
    },

    async getModelUrl(id) {
      const { data, error } = await supabase
        .from("model_assets")
        .select("original_path")
        .eq("product_id", id)
        .maybeSingle<{ original_path: string }>();
      if (error) throw toAppError(error);
      if (!data) throw new AppError("not_found", "This product has no 3D model.");
      return storage.signedUrl("originals", data.original_path);
    },

    async listImages(productId) {
      const { data, error } = await supabase
        .from("product_images")
        .select("id,product_id,path,alt,sort_order")
        .eq("product_id", productId)
        .order("sort_order", { ascending: true })
        .returns<ImageRow[]>();
      if (error) throw toAppError(error);

      const urls = await storage.signedUrls("originals", data.map((image) => image.path));
      return data.flatMap((image): ProductImage[] => {
        const url = urls.get(image.path);
        return url ? [{ id: image.id, productId, url, alt: image.alt, sortOrder: image.sort_order }] : [];
      });
    },

    async addImage(productId, file) {
      const extension = imageExtension(file.type);
      if (!extension) throw new AppError("storage", "Use a JPG, PNG or WebP image.");
      if (file.size > IMAGE_LIMITS.maxFileBytes) {
        throw new AppError("storage", "That image is over 5 MB. Choose a smaller one.");
      }

      const userId = await currentUserId(supabase);
      const row = await requireRow(productId);
      const imageId = crypto.randomUUID();
      const path = storagePaths.image({ userId, projectId: row.project_id, productId }, imageId, extension);

      const { data: last, error: lastError } = await supabase
        .from("product_images")
        .select("sort_order")
        .eq("product_id", productId)
        .order("sort_order", { ascending: false })
        .limit(1)
        .maybeSingle<{ sort_order: number }>();
      if (lastError) throw toAppError(lastError);
      const sortOrder = (last?.sort_order ?? -1) + 1;

      await storage.upload("originals", path, file, { contentType: file.type });

      const { error } = await supabase.from("product_images").insert({
        id: imageId,
        project_id: row.project_id,
        product_id: productId,
        path,
        sort_order: sortOrder,
      });
      if (error) {
        await removeQuietly(storage, "originals", [path]);
        throw toAppError(error);
      }

      return { id: imageId, productId, url: await storage.signedUrl("originals", path), alt: "", sortOrder };
    },

    async removeImage(imageId) {
      const { data, error } = await supabase
        .from("product_images")
        .select("path")
        .eq("id", imageId)
        .maybeSingle<{ path: string }>();
      if (error) throw toAppError(error);
      if (!data) throw new AppError("not_found", "This image no longer exists.");

      const { error: deleteError } = await supabase.from("product_images").delete().eq("id", imageId);
      if (deleteError) throw toAppError(deleteError);
      await removeQuietly(storage, "originals", [data.path]);
    },
  };
}
