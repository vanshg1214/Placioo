import { RESERVED_SLUGS, validateSiteSlug } from "@/lib/catalog/slug";
import { LOCAL_URL_PREFIX, type ShareSnapshot } from "@/lib/catalog/snapshot";
import { AppError } from "@/lib/errors";
import { publishedPaths } from "@/lib/storage/paths";
import type { PublishRepository, PublishedSite, SlugStatus } from "../types";
import { blobUrl, forgetBlobUrls, getDefaultBlobStore, type BlobStore } from "./blob-store";
import { findOwnedProduct, findOwnedProject, requireUserId } from "./guards";
import { blobKey } from "./project-content";
import { readDb, updateDb, type LocalSiteRecord } from "./store";

const toSite = (record: LocalSiteRecord): PublishedSite => ({
  projectId: record.projectId,
  slug: record.slug,
  isPublished: record.isPublished,
  version: record.version,
  publishedAt: record.publishedAt,
  takenDownAt: record.takenDownAt ?? null,
  takenDownReason: record.takenDownReason ?? null,
});

/** In local mode, public assets are blobs; the snapshot refers to them as `local-blob://<key>`. */
const localUrl = (key: string) => `${LOCAL_URL_PREFIX}${key}`;

/**
 * Turns a local snapshot's `local-blob://` references into real object URLs so
 * the public page can display them. Development mode only; the Supabase
 * backend stores real public URLs instead.
 */
export async function resolveLocalSnapshotUrls(snapshot: ShareSnapshot, blobs: BlobStore = getDefaultBlobStore()): Promise<ShareSnapshot> {
  const resolve = async (url: string | null): Promise<string | null> =>
    url?.startsWith(LOCAL_URL_PREFIX) ? blobUrl(blobs, url.slice(LOCAL_URL_PREFIX.length)) : url;

  const products = await Promise.all(
    snapshot.products.map(async (product) => ({
      ...product,
      posterUrl: await resolve(product.posterUrl),
      usdzUrl: await resolve(product.usdzUrl),
      model: { ...product.model, url: (await resolve(product.model.url)) ?? "" },
    })),
  );

  return { ...snapshot, products: products.filter((product) => product.model.url !== "") };
}

export function createLocalPublish(blobs: BlobStore = getDefaultBlobStore()): PublishRepository {
  const extensionOf = (key: string, fallback: string) => key.split(".").pop() ?? fallback;

  /** The project's random public folder id, created with its sharing settings (publishing saves them first). */
  function publicIdOf(db: ReturnType<typeof readDb>, projectId: string): string {
    const record = db.catalogs.find((c) => c.projectId === projectId);
    if (!record) throw new AppError("not_found", "Sharing isn't set up for this project yet.");
    return record.publicId;
  }

  return {
    async getSite(projectId) {
      const db = readDb();
      findOwnedProject(db, projectId);
      const record = db.sites.find((s) => s.projectId === projectId);
      return record ? toSite(record) : null;
    },

    async checkSlug(slug, projectId): Promise<SlugStatus> {
      const db = readDb();
      findOwnedProject(db, projectId);
      const problem = validateSiteSlug(slug);
      if (problem) return RESERVED_SLUGS.includes(slug) ? "reserved" : "invalid";
      // Addresses are global: another project (of any user) holding it makes it taken.
      return db.sites.some((s) => s.slug === slug && s.projectId !== projectId) ? "taken" : "available";
    },

    async stageProduct(projectId, version, productId) {
      const db = readDb();
      findOwnedProject(db, projectId);
      const publicId = publicIdOf(db, projectId);
      const product = findOwnedProduct(db, productId);
      const asset = db.assets.find((a) => a.productId === productId);
      if (!asset?.arKey || !asset.ar) {
        throw new AppError("conflict", `“${product.name}” has no AR-ready model yet. Generate it first.`);
      }

      const paths: string[] = [];
      const copy = async (from: string, path: string): Promise<string> => {
        const to = blobKey("published", path);
        await blobs.copy(from, to);
        paths.push(to);
        return localUrl(to);
      };

      const modelUrl = await copy(asset.arKey, publishedPaths.model(publicId, version, productId));
      const posterUrl = product.thumbnailKey
        ? await copy(product.thumbnailKey, publishedPaths.poster(publicId, version, productId, extensionOf(product.thumbnailKey, "webp")))
        : null;

      return { modelUrl, modelBytes: asset.ar.fileSize, posterUrl, paths };
    },

    async stageUsdz(projectId, version, productId, convert) {
      const db = readDb();
      findOwnedProject(db, projectId);
      const publicId = publicIdOf(db, projectId);
      const asset = db.assets.find((a) => a.productId === productId);
      const glb = asset?.arKey ? await blobs.get(asset.arKey) : null;
      if (!glb) throw new AppError("conflict", "This product has no AR-ready model yet.");

      const usdz = await convert(new Uint8Array(await glb.arrayBuffer()));
      const key = blobKey("published", publishedPaths.usdz(publicId, version, productId));
      await blobs.put(key, new Blob([usdz as BlobPart], { type: "model/vnd.usdz+zip" }));
      return { url: localUrl(key), path: key };
    },

    async commit(projectId, { slug, snapshot, assetPaths, version }) {
      let previousKeys: string[] = [];
      const site = updateDb((db) => {
        const userId = requireUserId(db);
        findOwnedProject(db, projectId);
        if (db.sites.some((s) => s.slug === slug && s.projectId !== projectId)) {
          throw new AppError("conflict", "That address was just taken. Please choose another.");
        }

        const now = new Date().toISOString();
        const existing = db.sites.find((s) => s.projectId === projectId);
        previousKeys = existing?.assetKeys.filter((key) => !assetPaths.includes(key)) ?? [];

        // An admin takedown (if any) is kept: republishing doesn't bring the site back.
        const record: LocalSiteRecord = { userId, projectId, slug, isPublished: true, version, publishedAt: now, snapshot, assetKeys: assetPaths };
        if (existing) Object.assign(existing, record);
        else db.sites.push(record);

        const project = db.projects.find((p) => p.id === projectId);
        if (project) project.status = "published";
        return toSite(existing ?? record);
      });

      // The new version is live; the old one's files are no longer needed.
      forgetBlobUrls(previousKeys);
      await blobs.remove(previousKeys);
      return site;
    },

    async discard(paths) {
      forgetBlobUrls(paths);
      await blobs.remove(paths);
    },

    async unpublish(projectId) {
      const keys = updateDb((db) => {
        findOwnedProject(db, projectId);
        const site = db.sites.find((s) => s.projectId === projectId);
        if (!site) throw new AppError("not_found", "This project isn't published.");

        const removed = site.assetKeys;
        site.isPublished = false;
        site.snapshot = null;
        site.assetKeys = [];
        const project = db.projects.find((p) => p.id === projectId);
        if (project) project.status = "draft";
        return removed;
      });
      forgetBlobUrls(keys);
      await blobs.remove(keys);
    },

    async getSnapshotBySlug(slug) {
      const db = readDb();
      const site = db.sites.find((s) => s.slug === slug.toLowerCase() && s.isPublished && !s.takenDownAt);
      // Like the database: a suspended owner's sites are offline.
      if (site && db.users.find((u) => u.id === site.userId)?.status === "suspended") return null;
      return site?.snapshot ? resolveLocalSnapshotUrls(structuredClone(site.snapshot), blobs) : null;
    },
  };
}
