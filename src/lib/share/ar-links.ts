import type { ArScaleMode } from "@/lib/ar/schema";

/**
 * Links that open native AR directly, without a page in between. They need a
 * PUBLIC https model URL (the AR apps download it themselves). Mirrored in
 * public/embed.js for websites that embed an AR button; keep the two in step.
 */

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
