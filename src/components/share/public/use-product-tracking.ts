"use client";

import { useCallback, useEffect } from "react";

import type { ModelViewerElement } from "@/components/ar/ar-viewer";
import type { TrackSource } from "@/lib/analytics/events";
import { track } from "@/lib/analytics/track";

/**
 * Counts what visitors do with one product: seeing it, turning it in 3D, and
 * starting AR. Returns the function to call when AR starts.
 */
export function useProductTracking(brand: string, product: string, source: TrackSource, viewer: ModelViewerElement | null, enabled = true) {
  useEffect(() => {
    if (enabled) track({ brand, product, kind: "view", source });
  }, [brand, product, source, enabled]);

  useEffect(() => {
    if (!viewer || !enabled) return;
    const onCameraChange = (event: Event) => {
      if ((event as CustomEvent<{ source?: string }>).detail?.source === "user-interaction") track({ brand, product, kind: "interact", source });
    };
    viewer.addEventListener("camera-change", onCameraChange);
    return () => viewer.removeEventListener("camera-change", onCameraChange);
  }, [viewer, brand, product, source, enabled]);

  return useCallback(() => {
    if (enabled) track({ brand, product, kind: "ar", source });
  }, [brand, product, source, enabled]);
}
