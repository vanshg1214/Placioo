import { PUBLIC_ROUTES } from "@/lib/constants";
import type { ShareSnapshot, SharedProduct } from "@/lib/catalog/snapshot";
import { quickLookUrl, sceneViewerIntent } from "./ar-links";

/**
 * Everything an AR button on another website needs, as served by
 * /api/share/<address>/<product>. Public data only: what the product page shows.
 */
export interface ShareData {
  name: string;
  /** The product page (the fallback for anything that can't start AR here). */
  pageUrl: string;
  embedUrl: string;
  qrUrl: string;
  posterUrl: string | null;
  label: string;
  /** Null when the owner turned AR off for this product. */
  ar: {
    scale: "fixed" | "auto";
    placement: "floor" | "wall";
    /** The product's AR-ready model: the backup AR inside Chrome loads it. */
    modelUrl: string;
    /** Android: opens Google Scene Viewer through ARCore (see sceneViewerIntent). */
    androidUrl: string;
    /** iPhone/iPad: opens AR Quick Look straight away (null: use the product page). */
    iosUrl: string | null;
  } | null;
}

export function toShareData(snapshot: ShareSnapshot, product: SharedProduct, origin: string): ShareData {
  const site = snapshot.site.brand.slug;
  const pageUrl = `${origin}${PUBLIC_ROUTES.product(site, product.slug)}`;
  return {
    name: product.name,
    pageUrl,
    embedUrl: `${origin}${PUBLIC_ROUTES.embedModel(site, product.slug)}`,
    qrUrl: `${origin}${PUBLIC_ROUTES.shareData(site, product.slug)}/qr`,
    posterUrl: product.posterUrl,
    label: snapshot.site.arLabel,
    ar: product.ar
      ? {
          scale: product.ar.scale,
          placement: product.ar.placement,
          modelUrl: product.model.url,
          androidUrl: sceneViewerIntent({ glbUrl: product.model.url, title: product.name, pageUrl, scale: product.ar.scale, placement: product.ar.placement }),
          iosUrl: product.usdzUrl ? quickLookUrl(product.usdzUrl, product.ar.scale) : null,
        }
      : null,
  };
}
