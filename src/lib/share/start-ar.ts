import type { Platform } from "@/lib/ar/device";
import type { ShareData } from "./share-data";

/**
 * Starts AR from a page that may sit inside someone else's website (an iframe),
 * where model-viewer's own AR launch isn't dependable. Mirrors public/embed.js.
 * Returns "qr" when this device can't do AR (a computer): show a QR code instead.
 */
export function startNativeAr(data: ShareData, platform: Platform): "started" | "qr" | "page" {
  if (platform === "desktop") return "qr";
  if (!data.ar) return openPage(data);

  // Android starts AR from the product page itself: a frame isn't allowed to use the camera.
  if (platform === "ios" && data.ar.iosUrl && !isFramed()) {
    // Quick Look only opens from a link with rel="ar" that contains an image.
    const link = document.createElement("a");
    link.rel = "ar";
    link.href = data.ar.iosUrl;
    link.appendChild(document.createElement("img"));
    document.body.appendChild(link);
    link.click();
    link.remove();
    return "started";
  }
  return openPage(data);
}

function openPage(data: ShareData): "page" {
  window.open(`${data.pageUrl}?ar=1`, "_blank", "noopener");
  return "page";
}

function isFramed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}
