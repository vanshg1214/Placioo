/**
 * Storage layout, shared by every backend so paths mean the same thing
 * everywhere (and match the SQL in supabase/migrations and the storage RLS
 * policies, which require the first segment to be the owner's user id).
 *
 *   originals/{user}/{project}/{product}/models/{file}.glb
 *   originals/{user}/{project}/{product}/images/{file}.{ext}
 *   derived/{user}/{project}/{product}/thumb.{webp|png}
 *   derived/{user}/{project}/{product}/ar/{file}.glb          generated AR-ready model
 *   originals/{user}/{project}/branding/{logo|favicon}-{id}.{ext}   catalog logo and favicon (private draft)
 *   published/{publicId}/v{n}/{product}/...                   PUBLIC files of publication n (model, iPhone AR file, poster)
 *   (`publicId` is a random per-project id: public addresses reveal neither the user nor the project)
 */

export type Bucket = "originals" | "derived" | "published";

interface ProductScope {
  userId: string;
  projectId: string;
  productId: string;
}

const productPrefix = ({ userId, projectId, productId }: ProductScope) =>
  `${userId}/${projectId}/${productId}`;

export const storagePaths = {
  model: (scope: ProductScope, fileId: string) => `${productPrefix(scope)}/models/${fileId}.glb`,

  image: (scope: ProductScope, fileId: string, extension: string) =>
    `${productPrefix(scope)}/images/${fileId}.${extension}`,

  arModel: (scope: ProductScope, fileId: string) => `${productPrefix(scope)}/ar/${fileId}.glb`,

  thumbnail: (scope: ProductScope, extension: string) =>
    `${productPrefix(scope)}/thumb.${extension}`,
} as const;

export const brandingPaths = {
  image: (userId: string, projectId: string, kind: "logo" | "favicon", fileId: string, extension: string) =>
    `${userId}/${projectId}/branding/${kind}-${fileId}.${extension}`,
} as const;

/** Public (published) files. `version` separates publications so a re-publish swaps atomically. */
export const publishedPaths = {
  model: (publicId: string, version: number, productId: string) => `${publicId}/v${version}/${productId}/model.glb`,
  poster: (publicId: string, version: number, productId: string, extension: string) =>
    `${publicId}/v${version}/${productId}/poster.${extension}`,
  usdz: (publicId: string, version: number, productId: string) => `${publicId}/v${version}/${productId}/model.usdz`,
} as const;

/** File extension for an image MIME type; `null` when it isn't an allowed type. */
export function imageExtension(mimeType: string): "jpg" | "png" | "webp" | null {
  switch (mimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return null;
  }
}
