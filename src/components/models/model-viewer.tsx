"use client";

import { Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

interface ModelViewerProps {
  /** URL of a GLB (blob: or signed https URL). */
  src: string;
  alt: string;
  className?: string;
  autoRotate?: boolean;
}

/**
 * Interactive 3D preview. The <model-viewer> library (and its copy of
 * three.js) is large, so it is only loaded in the browser when first needed.
 *
 * Neutral tone mapping is used deliberately: it keeps product colours
 * faithful instead of washing them out, and matches how the AR viewers
 * render the same file.
 */
export function ModelViewer({ src, alt, className, autoRotate = false }: ModelViewerProps) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import("@google/model-viewer")
      .then(() => !cancelled && setReady(true))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  // A new source means a fresh load; reset the overlay without an effect-driven cascade.
  const [lastSrc, setLastSrc] = useState(src);
  if (src !== lastSrc) {
    setLastSrc(src);
    setLoaded(false);
    setFailed(false);
  }

  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {ready && !failed && (
        <model-viewer
          key={src}
          src={src}
          alt={alt}
          camera-controls
          auto-rotate={autoRotate}
          interaction-prompt="auto"
          touch-action="pan-y"
          tone-mapping="neutral"
          shadow-intensity="1"
          shadow-softness="0.9"
          style={{ width: "100%", height: "100%", background: "transparent" }}
          ref={(element: HTMLElement | null) => {
            if (!element) return;
            element.addEventListener("load", () => setLoaded(true), { once: true });
            element.addEventListener("error", () => setFailed(true), { once: true });
          }}
        />
      )}

      {!loaded && !failed && (
        <div className="absolute inset-0 flex items-center justify-center text-muted-foreground" role="status">
          <Loader2 className="size-6 animate-spin" aria-hidden />
          <span className="sr-only">Loading 3D model</span>
        </div>
      )}

      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
          <TriangleAlert className="size-6 text-warning" aria-hidden />
          <p>This model couldn&apos;t be displayed. Your browser may not support WebGL, or the file may be damaged.</p>
        </div>
      )}
    </div>
  );
}
