import type { ArPlacement, ArScaleMode } from "@/lib/ar/schema";

/**
 * Links that open native AR directly, without a page in between. They need a
 * PUBLIC https model URL (the AR apps download it themselves). Mirrored in
 * public/embed.js for websites that embed an AR button; keep the two in step.
 */

/**
 * Android: Google Scene Viewer, exactly as model-viewer opens it. If Scene
 * Viewer isn't available the phone opens `fallbackUrl` (the product page) instead.
 */
export function sceneViewerIntent(input: {
  glbUrl: string;
  title: string;
  fallbackUrl: string;
  scale: ArScaleMode;
  placement: ArPlacement;
}): string {
  const params = new URLSearchParams({ mode: "ar_preferred", disable_occlusion: "true", title: input.title.slice(0, 60) });
  if (input.scale === "fixed") params.set("resizable", "false");
  if (input.placement === "wall") params.set("enable_vertical_placement", "true");
  return (
    `intent://arvr.google.com/scene-viewer/1.2?${params.toString()}&file=${encodeURIComponent(input.glbUrl)}` +
    `#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;` +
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
