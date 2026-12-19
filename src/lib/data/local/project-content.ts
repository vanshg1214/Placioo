import { legacyBrandingPaths, parseCatalogConfig } from "@/lib/catalog/schema";
import { storagePaths, type Bucket } from "@/lib/storage/paths";
import { uniqueSlug } from "@/lib/utils/slug";
import { brandProductSlugs } from "./guards";
import { newId, type LocalDatabase } from "./store";

/** Blob keys mirror Supabase `bucket/path` addressing. */
export const blobKey = (bucket: Bucket, path: string) => `${bucket}/${path}`;

/** Every stored file that belongs to a project (models, thumbnails, images, branding, published copies). */
export function projectBlobKeys(db: LocalDatabase, projectId: string): string[] {
  const keys: string[] = [];
  for (const catalog of db.catalogs) {
    if (catalog.projectId !== projectId) continue;
    for (const path of legacyBrandingPaths(catalog.config)) keys.push(blobKey("originals", path));
  }
  for (const site of db.sites) if (site.projectId === projectId) keys.push(...site.assetKeys);
  for (const product of db.products) {
    if (product.projectId === projectId && product.thumbnailKey) keys.push(product.thumbnailKey);
  }
  for (const asset of db.assets) {
    if (asset.projectId !== projectId) continue;
    keys.push(asset.modelKey);
    if (asset.arKey) keys.push(asset.arKey);
  }
  for (const image of db.images) if (image.projectId === projectId) keys.push(image.key);
  return keys;
}

export interface BlobCopy {
  from: string;
  to: string;
}

/**
 * Copies categories, products, models and image records from one project to
 * another inside `db` (records only). Returns the file copies the caller
 * must perform. New ids and keys are generated so the two projects never
 * share a file — deleting one can't break the other.
 */
export function cloneProjectContent(
  db: LocalDatabase,
  userId: string,
  sourceProjectId: string,
  copyProjectId: string,
): BlobCopy[] {
  const copies: BlobCopy[] = [];
  const categoryIds = new Map<string, string>();

  for (const category of db.categories.filter((c) => c.projectId === sourceProjectId)) {
    const id = newId();
    categoryIds.set(category.id, id);
    db.categories.push({ ...category, id, projectId: copyProjectId });
  }

  for (const preset of db.lookPresets.filter((p) => p.projectId === sourceProjectId)) {
    db.lookPresets.push({ ...structuredClone(preset), id: newId(), projectId: copyProjectId });
  }

  /** Old product id → new product id, so the copied catalog points at the copied products. */
  const productIds = new Map<string, string>();

  for (const product of db.products.filter((p) => p.projectId === sourceProjectId)) {
    const productId = newId();
    productIds.set(product.id, productId);
    const scope = { userId, projectId: copyProjectId, productId };

    let thumbnailKey: string | null = null;
    if (product.thumbnailKey) {
      const extension = product.thumbnailKey.split(".").pop() ?? "webp";
      thumbnailKey = blobKey("derived", storagePaths.thumbnail(scope, extension));
      copies.push({ from: product.thumbnailKey, to: thumbnailKey });
    }

    // Product links are /p/<brand>/<product>: the copy needs its own address in the brand.
    const brandId = db.projects.find((p) => p.id === copyProjectId)?.brandId;
    const slug = brandId ? uniqueSlug(product.slug, brandProductSlugs(db, brandId), "product") : product.slug;

    db.products.push({
      ...product,
      id: productId,
      projectId: copyProjectId,
      slug,
      categoryId: product.categoryId ? (categoryIds.get(product.categoryId) ?? null) : null,
      thumbnailKey,
    });

    for (const appearance of db.appearances.filter((a) => a.productId === product.id)) {
      db.appearances.push({ ...structuredClone(appearance), projectId: copyProjectId, productId });
    }

    for (const arConfig of db.arConfigs.filter((a) => a.productId === product.id)) {
      db.arConfigs.push({ ...structuredClone(arConfig), projectId: copyProjectId, productId });
    }

    for (const asset of db.assets.filter((a) => a.productId === product.id)) {
      const modelKey = blobKey("originals", storagePaths.model(scope, newId()));
      copies.push({ from: asset.modelKey, to: modelKey });

      let arKey: string | null = null;
      if (asset.arKey) {
        arKey = blobKey("derived", storagePaths.arModel(scope, newId()));
        copies.push({ from: asset.arKey, to: arKey });
      }
      db.assets.push({ ...structuredClone(asset), id: newId(), productId, projectId: copyProjectId, modelKey, arKey });
    }

    for (const image of db.images.filter((i) => i.productId === product.id)) {
      const extension = image.key.split(".").pop() ?? "jpg";
      const key = blobKey("originals", storagePaths.image(scope, newId(), extension));
      copies.push({ from: image.key, to: key });
      db.images.push({ ...image, id: newId(), productId, projectId: copyProjectId, key });
    }
  }

  // The sharing settings are copied (products remapped). The copy is never published.
  for (const catalog of db.catalogs.filter((c) => c.projectId === sourceProjectId)) {
    const config = parseCatalogConfig(structuredClone(catalog.config));
    config.hiddenProducts = config.hiddenProducts.flatMap((id) => productIds.get(id) ?? []);
    config.catalogue.productOrder = config.catalogue.productOrder.flatMap((id) => productIds.get(id) ?? []);
    config.catalogue.enabled = false;
    // The copy gets its own public folder id: it must never share files with the original.
    db.catalogs.push({ userId, projectId: copyProjectId, publicId: newId(), config, updatedAt: new Date().toISOString() });
  }

  return copies;
}
