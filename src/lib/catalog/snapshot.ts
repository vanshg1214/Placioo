import { arModes, type ArConfig, type ArPlacement, type ArScaleMode } from "@/lib/ar/schema";
import type { Product } from "@/types/domain";
import { CATALOG_CONFIG_VERSION, parseCatalogConfig, type CatalogConfig, type CatalogueSettings } from "./schema";
import type { ViewerLook } from "./viewer-look";

/**
 * The public snapshot: an immutable, self-contained copy of everything an
 * anonymous visitor may see (product links, embeds, the optional catalogue).
 * Public pages read ONLY this, never the live tables, so unshared products,
 * user ids and private file paths can't leak, and editing can't change what is
 * live until the owner publishes again.
 */

export interface SharedProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number | null;
  currency: string;
  posterUrl: string | null;
  /** The AR-ready model (it already includes the owner's size and material edits). */
  model: { url: string; sizeBytes: number };
  /** iPhone/iPad AR file, so an AR button can open Quick Look in one tap. Null if it couldn't be made. */
  usdzUrl: string | null;
  /** Null when AR is switched off for the product (the 3D view still works). */
  ar: { scale: ArScaleMode; placement: ArPlacement; modes: string } | null;
  viewer: ViewerLook;
}

export interface ShareSnapshot {
  version: 2;
  site: {
    slug: string;
    name: string;
    publishedAt: string;
    arLabel: string;
  };
  /** The catalogue page, or null when the owner hasn't turned one on. */
  catalogue: (Omit<CatalogueSettings, "enabled" | "productOrder"> & { productIds: string[] }) | null;
  products: SharedProduct[];
}

/** What publishing resolved for one product: public URLs and its saved viewer settings. */
export interface ProductPublication {
  modelUrl: string;
  modelBytes: number;
  posterUrl: string | null;
  usdzUrl: string | null;
  ar: ArConfig;
  viewer: ViewerLook;
}

export interface SnapshotInput {
  slug: string;
  projectName: string;
  config: CatalogConfig;
  products: readonly Product[];
  publications: ReadonlyMap<string, ProductPublication>;
  publishedAt: string;
}

/** The products that get public links: Active, with a 3D model, and not hidden by the owner. */
export function selectSharedProducts(products: readonly Product[], hiddenIds: readonly string[] = []): Product[] {
  const hidden = new Set(hiddenIds);
  return products.filter((product) => product.status === "active" && product.model !== null && !hidden.has(product.id));
}

/** Catalogue order: the owner's order first, then any other shared product in project order. */
export function orderCatalogue(sharedIds: readonly string[], productOrder: readonly string[]): string[] {
  const shared = new Set(sharedIds);
  const ordered = productOrder.filter((id, index) => shared.has(id) && productOrder.indexOf(id) === index);
  const placed = new Set(ordered);
  // A product shared after the order was set still appears, at the end.
  return [...ordered, ...sharedIds.filter((id) => !placed.has(id))];
}

export function buildSnapshot(input: SnapshotInput): ShareSnapshot {
  const { config, publications } = input;

  const products: SharedProduct[] = selectSharedProducts(input.products, config.hiddenProducts).flatMap((product) => {
    const publication = publications.get(product.id);
    if (!publication) return []; // nothing was published for it: never list a product that can't show
    return [
      {
        id: product.id,
        slug: product.slug,
        name: product.name,
        description: product.description,
        price: product.price,
        currency: product.currency,
        posterUrl: publication.posterUrl,
        model: { url: publication.modelUrl, sizeBytes: publication.modelBytes },
        usdzUrl: publication.usdzUrl,
        ar: product.arEnabled ? { scale: publication.ar.scale, placement: publication.ar.placement, modes: arModes(publication.ar) } : null,
        viewer: publication.viewer,
      },
    ];
  });

  const { enabled, productOrder, ...catalogue } = config.catalogue;
  return {
    version: CATALOG_CONFIG_VERSION,
    site: { slug: input.slug, name: input.projectName, publishedAt: input.publishedAt, arLabel: config.arLabel },
    catalogue: enabled ? { ...catalogue, productIds: orderCatalogue(products.map((p) => p.id), productOrder) } : null,
    products,
  };
}

export function findSharedProduct(snapshot: ShareSnapshot, slug: string): SharedProduct | undefined {
  return snapshot.products.find((product) => product.slug === slug);
}

// --- Reading a snapshot back ---------------------------------------------------

const str = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
const num = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const obj = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Marks assets that live in the browser's local store (development mode only). */
export const LOCAL_URL_PREFIX = "local-blob://";

/** Public asset URLs must be https (or a local blob in local dev mode); anything else is dropped. */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return /^https:\/\//i.test(value) || value.startsWith(LOCAL_URL_PREFIX) || value.startsWith("blob:") ? value : null;
}

function parseViewer(value: unknown): ViewerLook {
  const v = obj(value);
  const cam = obj(v.camera);
  return {
    exposure: Math.min(3, Math.max(0.3, num(v.exposure, 1))),
    environmentUrl: safeUrl(v.environmentUrl),
    shadowIntensity: Math.min(1, Math.max(0, num(v.shadowIntensity, 0.5))),
    shadowSoftness: Math.min(1, Math.max(0, num(v.shadowSoftness, 0.3))),
    toneMapping: v.toneMapping === "aces" ? "aces" : "neutral",
    background: typeof v.background === "string" && /^#[0-9a-fA-F]{6}$/.test(v.background) ? v.background : null,
    camera:
      typeof cam.orbit === "string" && typeof cam.target === "string"
        ? { orbit: cam.orbit.slice(0, 80), target: cam.target.slice(0, 80), fov: Math.min(90, Math.max(10, num(cam.fov, 40))) }
        : null,
  };
}

function parseProduct(value: unknown): SharedProduct | null {
  const p = obj(value);
  const id = str(p.id);
  const slug = str(p.slug);
  const modelUrl = safeUrl(obj(p.model).url);
  if (!id || !slug || !modelUrl) return null;
  const ar = obj(p.ar);

  return {
    id,
    slug,
    name: str(p.name, "Untitled").slice(0, 200),
    description: str(p.description).slice(0, 5000),
    price: typeof p.price === "number" && Number.isFinite(p.price) ? p.price : null,
    currency: /^[A-Z]{3}$/.test(str(p.currency)) ? str(p.currency) : "USD",
    posterUrl: safeUrl(p.posterUrl),
    model: { url: modelUrl, sizeBytes: num(obj(p.model).sizeBytes) },
    usdzUrl: safeUrl(p.usdzUrl),
    ar:
      Object.keys(ar).length > 0
        ? {
            scale: ar.scale === "auto" ? "auto" : "fixed",
            placement: ar.placement === "wall" ? "wall" : "floor",
            modes: str(ar.modes, "webxr scene-viewer quick-look")
              .split(" ")
              .filter((mode) => ["webxr", "scene-viewer", "quick-look"].includes(mode))
              .join(" "),
          }
        : null,
    viewer: parseViewer(p.viewer),
  };
}

/**
 * Validates data fetched for a PUBLIC page. The snapshot came from our own
 * database, but a public page never trusts stored JSON blindly: bad parts are
 * repaired or dropped, unsafe URLs removed, and `null` means "nothing to show"
 * (including snapshots left by the old website builder).
 */
export function parseSnapshot(input: unknown): ShareSnapshot | null {
  const root = obj(input);
  const site = obj(root.site);
  const slug = str(site.slug);
  if (!slug || root.version !== CATALOG_CONFIG_VERSION) return null;

  const products = (Array.isArray(root.products) ? root.products : []).flatMap((product) => parseProduct(product) ?? []);
  const ids = new Set(products.map((product) => product.id));
  const rawCatalogue = obj(root.catalogue);
  let catalogue: ShareSnapshot["catalogue"] = null;
  if (Object.keys(rawCatalogue).length > 0) {
    // Reuse the settings validator for the look; product ids must point at shared products.
    const { heading, intro, layout, columns, font, showPrice, theme } = parseCatalogConfig({ catalogue: rawCatalogue }).catalogue;
    const settings = { heading, intro, layout, columns, font, showPrice, theme };
    const productIds = (Array.isArray(rawCatalogue.productIds) ? rawCatalogue.productIds : []).filter(
      (id): id is string => typeof id === "string" && ids.has(id),
    );
    catalogue = { ...settings, productIds };
  }

  return {
    version: CATALOG_CONFIG_VERSION,
    site: {
      slug,
      name: str(site.name, slug).slice(0, 120),
      publishedAt: str(site.publishedAt),
      arLabel: str(site.arLabel, "View in your room").slice(0, 30) || "View in your room",
    },
    catalogue,
    products,
  };
}
