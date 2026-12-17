/**
 * Renders a preview image of a GLB in the browser, using the same
 * <model-viewer> engine that powers the on-page 3D view (and later AR), so
 * the thumbnail matches what customers will see.
 */

const SIZE = 512;
const TIMEOUT_MS = 25_000;

function waitFor(target: EventTarget, success: string, failure: string): Promise<void> {
  return new Promise((resolve, reject) => {
    target.addEventListener(success, () => resolve(), { once: true });
    target.addEventListener(failure, () => reject(new Error("Model failed to load")), { once: true });
  });
}

function nextFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const step = (remaining: number) =>
      remaining <= 0 ? resolve() : requestAnimationFrame(() => step(remaining - 1));
    step(count);
  });
}

/**
 * Returns a WebP (or PNG fallback) preview, or `null` if one couldn't be made
 * (WebGL unavailable, hidden tab, timeout). A missing thumbnail must never
 * stop a model from being saved, so this never throws.
 */
export async function generateThumbnail(glb: Blob): Promise<Blob | null> {
  if (typeof document === "undefined") return null;

  const url = URL.createObjectURL(glb);
  // Must be "visible" to the viewer's IntersectionObserver, but invisible to people.
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;top:0;left:0;width:${SIZE}px;height:${SIZE}px;opacity:0;pointer-events:none;z-index:-1;`;

  try {
    await import("@google/model-viewer");

    const viewer = document.createElement("model-viewer");
    viewer.setAttribute("src", url);
    viewer.setAttribute("loading", "eager");
    viewer.setAttribute("tone-mapping", "neutral");
    viewer.setAttribute("shadow-intensity", "0.8");
    viewer.setAttribute("camera-orbit", "30deg 75deg auto");
    viewer.style.cssText = "width:100%;height:100%;--poster-color:transparent;background:transparent;";

    host.append(viewer);
    document.body.append(host);

    await Promise.race([
      waitFor(viewer, "load", "error"),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Thumbnail timed out")), TIMEOUT_MS)),
    ]);
    await nextFrames(3);

    const webp = await viewer.toBlob({ mimeType: "image/webp", qualityArgument: 0.85, idealAspect: true });
    // Browsers without WebP encoding silently return PNG; both are accepted.
    return webp.size > 0 ? webp : null;
  } catch (error) {
    console.warn("Could not generate a thumbnail", error);
    return null;
  } finally {
    host.remove();
    URL.revokeObjectURL(url);
  }
}
