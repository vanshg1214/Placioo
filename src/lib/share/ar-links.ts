import type { ArPlacement, ArScaleMode } from "@/lib/ar/schema";

/**
 * Links that open the phones' own AR apps directly, without a page in between.
 * They need a PUBLIC https model URL (the AR apps download it themselves).
 * public/embed.js gets them ready-made from /api/share.
 */

/**
 * Android: Google Scene Viewer, opened through Google Play Services for AR
 * (ARCore, com.google.ar.core) in AR-only mode, as Google documents for AR.
 *
 * model-viewer opens it through the Google app instead, and since October 2026
 * Google app updates make that crash on launch ("Google keeps stopping",
 * google-ar/arcore-android-sdk issues 1795 and 1797). If ARCore isn't installed
 * the phone opens `fallbackUrl` (the product page) instead.
 */
export function sceneViewerIntent(input: { glbUrl: string; title: string; fallbackUrl: string; scale: ArScaleMode; placement: ArPlacement }): string {
  const params = new URLSearchParams({ mode: "ar_only", disable_occlusion: "true", title: input.title.slice(0, 60) });
  if (input.scale === "fixed") params.set("resizable", "false");
  if (input.placement === "wall") params.set("enable_vertical_placement", "true");
  return (
    `intent://arvr.google.com/scene-viewer/1.2?${params.toString()}&file=${encodeURIComponent(input.glbUrl)}` +
    `#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;` +
    `S.browser_fallback_url=${encodeURIComponent(input.fallbackUrl)};end;`
  );
}

/**
 * iPhone/iPad: AR Quick Look opens a USDZ from a link with rel="ar" that wraps
 * an image. `allowsContentScaling=0` keeps the product at true size.
 */
export function quickLookUrl(usdzUrl: string, scale: ArScaleMode): string {
  return scale === "fixed" ? `${usdzUrl}#allowsContentScaling=0` : usdzUrl;
}

/** The product page with a hint that the visitor came to start AR. */
export function arFallbackUrl(productPageUrl: string): string {
  const url = new URL(productPageUrl);
  url.searchParams.set("ar", "1");
  return url.toString();
}
