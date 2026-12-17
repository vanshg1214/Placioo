import { generateArModel } from "@/lib/ar/generate";
import { arSourceHash } from "@/lib/ar/source-hash";
import type { ArPlacement } from "@/lib/ar/schema";
import { usdzConverter } from "@/lib/ar/usdz";
import { createDefaultCatalogConfig } from "@/lib/catalog/schema";
import { validateSiteSlug } from "@/lib/catalog/slug";
import { buildSnapshot, selectSharedProducts, type ProductPublication } from "@/lib/catalog/snapshot";
import { viewerLookFrom } from "@/lib/catalog/viewer-look";
import type { DataBackend, PublishedSite, UsdzConverter } from "@/lib/data/types";
import { parseEditorConfig } from "@/lib/editor/schema";
import { AppError } from "@/lib/errors";
import type { Product } from "@/types/domain";

export type PublishStep =
  | { step: "checking" }
  | { step: "preparing"; current: number; total: number; productName: string }
  | { step: "copying"; current: number; total: number; productName: string }
  | { step: "going-live" };

type PublishBackend = Pick<DataBackend, "projects" | "products" | "appearances" | "ar" | "catalog" | "publish">;

interface PublishOptions {
  backend: PublishBackend;
  projectId: string;
  slug: string;
  onStep?: (step: PublishStep) => void;
  /** Injectable so tests don't need a network (reads a model URL into bytes). */
  readBytes?: (url: string) => Promise<Uint8Array>;
  /** Makes the iPhone AR file; null skips it (tests, or when it can't run). */
  makeUsdz?: ((placement: ArPlacement) => UsdzConverter) | null;
  now?: () => Date;
}

const SLUG_PROBLEMS: Record<string, string> = {
  taken: "That address is already used by someone else. Please choose a different one.",
  reserved: "That address is reserved. Please choose another.",
  invalid: "That address isn't valid. Use lowercase letters, numbers and single hyphens.",
};

/**
 * Publishes a project's shared products: their links, embeds and (if turned on) the catalogue.
 *
 *  1. Checks the address and that something can actually go live.
 *  2. Makes sure each product has an up-to-date AR-ready model (it is what
 *     visitors see AND launch in AR, with the owner's size and material edits).
 *  3. Copies the public files into public storage, and makes the iPhone AR file.
 *  4. Builds the immutable snapshot and makes it live.
 *
 * If anything fails, files copied so far are deleted again and the previous
 * live version (if any) is left exactly as it was. A product whose iPhone file
 * can't be made still goes live: its AR button falls back to the product page.
 */
export async function publishProject({
  backend,
  projectId,
  slug,
  onStep,
  readBytes,
  makeUsdz = usdzConverter,
  now = () => new Date(),
}: PublishOptions): Promise<PublishedSite> {
  onStep?.({ step: "checking" });

  const problem = validateSiteSlug(slug);
  if (problem) throw new AppError("conflict", problem);

  // Sharing settings own the project's public folder id, so they must exist before anything is copied.
  let config = await backend.catalog.getConfig(projectId);
  if (!config) {
    config = createDefaultCatalogConfig();
    await backend.catalog.saveConfig(projectId, config);
  }

  const [project, products, site] = await Promise.all([
    backend.projects.get(projectId),
    backend.products.list(projectId),
    backend.publish.getSite(projectId),
  ]);
  if (!project) throw new AppError("not_found", "This project no longer exists.");

  const status = await backend.publish.checkSlug(slug, projectId);
  if (status !== "available") throw new AppError("conflict", SLUG_PROBLEMS[status] ?? SLUG_PROBLEMS.invalid);

  const live = selectSharedProducts(products, config.hiddenProducts);
  if (live.length === 0) {
    throw new AppError("conflict", "Nothing to share yet. A product needs a 3D model and the status Active to get a link.");
  }

  const version = (site?.version ?? 0) + 1;
  const staged: string[] = [];
  const publications = new Map<string, ProductPublication>();

  try {
    // One product at a time, so memory stays flat for big projects.
    for (const [index, product] of live.entries()) {
      const position = { current: index + 1, total: live.length, productName: product.name };

      onStep?.({ step: "preparing", ...position });
      await ensureFreshArModel(backend, product, readBytes);

      onStep?.({ step: "copying", ...position });
      const files = await backend.publish.stageProduct(projectId, version, product.id);
      staged.push(...files.paths);

      const [saved, arConfig] = await Promise.all([backend.appearances.get(product.id), backend.ar.getConfig(product.id)]);

      let usdzUrl: string | null = null;
      if (makeUsdz && product.arEnabled && arConfig.quickLook) {
        try {
          const usdz = await backend.publish.stageUsdz(projectId, version, product.id, makeUsdz(arConfig.placement));
          staged.push(usdz.path);
          usdzUrl = usdz.url;
        } catch (error) {
          // iPhones then open AR from the product page instead (model-viewer converts there).
          console.warn(`Couldn't make the iPhone AR file for “${product.name}”`, error);
        }
      }

      publications.set(product.id, {
        modelUrl: files.modelUrl,
        modelBytes: files.modelBytes,
        posterUrl: files.posterUrl,
        usdzUrl,
        ar: arConfig,
        viewer: viewerLookFrom(parseEditorConfig(saved?.config)),
      });
    }

    onStep?.({ step: "going-live" });
    const snapshot = buildSnapshot({
      slug,
      projectName: project.name,
      config,
      products,
      publications,
      publishedAt: now().toISOString(),
    });

    return await backend.publish.commit(projectId, { slug, snapshot, assetPaths: staged, version });
  } catch (error) {
    // Leave no half-published files behind; the previous live version is untouched.
    await backend.publish.discard(staged).catch(() => undefined);
    throw error;
  }
}

/** Builds (or rebuilds) the AR-ready model when it is missing or no longer matches the saved edits. */
async function ensureFreshArModel(
  backend: PublishBackend,
  product: Product,
  readBytes: PublishOptions["readBytes"],
): Promise<void> {
  const saved = await backend.appearances.get(product.id);
  const { transform, materials } = parseEditorConfig(saved?.config);
  const current = await arSourceHash(transform, materials);

  if (product.model?.ar?.sourceHash === current) return;
  await generateArModel({ backend, productId: product.id, readBytes });
}
