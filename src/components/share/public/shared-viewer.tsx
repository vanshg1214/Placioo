"use client";

import { useState } from "react";

import { ArViewer, type ModelViewerElement } from "@/components/ar/ar-viewer";
import { DEFAULT_AR_CONFIG } from "@/lib/ar/schema";
import type { SharedProduct } from "@/lib/catalog/snapshot";

/** The model-viewer AR settings a shared product carries. */
export function arConfigOf(product: SharedProduct) {
  const modes = product.ar?.modes.split(" ") ?? [];
  return {
    ...DEFAULT_AR_CONFIG,
    scale: product.ar?.scale ?? DEFAULT_AR_CONFIG.scale,
    placement: product.ar?.placement ?? DEFAULT_AR_CONFIG.placement,
    // "sceneViewer" means Android, whichever Android mode a link was published with.
    sceneViewer: modes.includes("webxr") || modes.includes("scene-viewer"),
    quickLook: modes.includes("quick-look"),
  };
}

/**
 * One shared product in 3D, plus what an AR button needs to start AR from it.
 * The viewer's own AR button is hidden: the page shows its own, larger one.
 */
export function useSharedViewer(product: SharedProduct, options: { className?: string; autoRotate?: boolean } = {}) {
  const [element, setElement] = useState<ModelViewerElement | null>(null);
  const [canActivate, setCanActivate] = useState<boolean | null>(null);

  const viewer = (
    <ArViewer
      src={product.model.url}
      iosSrc={product.usdzUrl}
      alt={product.name}
      config={arConfigOf(product)}
      arActive={product.ar !== null}
      look={product.viewer}
      autoRotate={options.autoRotate}
      onCanActivate={setCanActivate}
      onElement={setElement}
      // An empty slot replaces model-viewer's default button.
      arButton={<span slot="ar-button" hidden />}
      className={options.className}
    />
  );
  return { viewer, element, canActivate };
}
