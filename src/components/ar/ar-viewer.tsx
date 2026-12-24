"use client";

import { Loader2, ScanLine, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useDevice } from "@/hooks/use-device";
import { arModes, type ArConfig } from "@/lib/ar/schema";
import { openSceneViewer, sceneViewerFailedHere } from "@/lib/ar/scene-viewer-backup";
import { sceneViewerIntent } from "@/lib/share/ar-links";
import { avoidInvisibleArModels } from "@/lib/ar/webxr-fix";
import type { ViewerLook } from "@/lib/catalog/viewer-look";
import { cn } from "@/lib/utils";

interface ArViewerProps {
  /** URL of the GLB to show (the AR-ready file when AR is available). */
  src: string;
  alt: string;
  config: ArConfig;
  /** When false the model is only shown in 3D and no AR button is offered. */
  arActive: boolean;
  /** Reports whether this device can start AR (null while still checking). */
  onCanActivate?: (can: boolean) => void;
  className?: string;
  /** A product's saved look (environment, exposure, shadow, camera). Omit for the studio defaults. */
  look?: ViewerLook;
  autoRotate?: boolean;
  /** Replaces the default AR button, e.g. to match a catalog's theme. Must set slot="ar-button". */
  arButton?: React.ReactNode;
  /** A ready-made iPhone AR file; without it model-viewer converts on the phone when AR starts. */
  iosSrc?: string | null;
  /** Gives the viewer element to the caller, e.g. so an AR button outside it can start AR. */
  onElement?: (element: ModelViewerElement | null) => void;
}

export type ModelViewerElement = HTMLElement & { canActivateAR?: boolean; activateAR?: () => Promise<void> };

/**
 * <model-viewer> with real AR. The AR button only appears where the device
 * can actually launch AR; everything else (desktop, unsupported phones) just
 * gets the interactive 3D view. Nothing here pretends AR works.
 *
 *  - Android: Google Scene Viewer through ARCore from our AR buttons; model-viewer's
 *    AR inside Chrome (WebXR) on phones where it crashed (lib/ar/scene-viewer-backup).
 *  - iPhone/iPad Safari: AR Quick Look (a USDZ is generated on the fly from the model).
 */
export function ArViewer({
  src,
  alt,
  config,
  arActive,
  onCanActivate,
  className,
  look,
  autoRotate,
  arButton,
  iosSrc,
  onElement,
}: ArViewerProps) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const device = useDevice();
  const [loaded, setLoaded] = useState(false);
  const element = useRef<ModelViewerElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    avoidInvisibleArModels();
    import("@google/model-viewer")
      .then(() => !cancelled && setReady(true))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  // A new file is a fresh load; reset the overlay without an effect-driven cascade.
  const [lastSrc, setLastSrc] = useState(src);
  if (src !== lastSrc) {
    setLastSrc(src);
    setLoaded(false);
    setFailed(false);
  }

  useEffect(() => {
    const node = element.current;
    if (!ready || !node) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    const report = () => onCanActivate?.(Boolean(node.canActivateAR));
    const onLoad = () => {
      setLoaded(true);
      // model-viewer decides AR support shortly after load, so check a few times.
      report();
      timers.push(setTimeout(report, 400), setTimeout(report, 1500));
    };
    const onError = () => setFailed(true);

    node.addEventListener("load", onLoad);
    node.addEventListener("error", onError);
    node.addEventListener("ar-status", report);
    // AR can start before the 3D view has loaded (model-viewer loads it on the way in),
    // so on a slow connection say so as soon as model-viewer knows.
    const early = setInterval(() => {
      if (!node.canActivateAR) return;
      clearInterval(early);
      onCanActivate?.(true);
    }, 250);
    timers.push(setTimeout(() => clearInterval(early), 15_000));
    return () => {
      clearInterval(early);
      timers.forEach(clearTimeout);
      node.removeEventListener("load", onLoad);
      node.removeEventListener("error", onError);
      node.removeEventListener("ar-status", report);
    };
  }, [ready, src, onCanActivate]);

  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {ready && !failed && (
        <model-viewer
          key={src}
          ref={(node: HTMLElement | null) => {
            element.current = node;
            onElement?.(node);
          }}
          src={src}
          alt={alt}
          camera-controls
          touch-action="pan-y"
          interaction-prompt="auto"
          auto-rotate={autoRotate}
          tone-mapping={look?.toneMapping ?? "neutral"}
          shadow-intensity={String(look?.shadowIntensity ?? 1)}
          shadow-softness={String(look?.shadowSoftness ?? 0.9)}
          {...(look
            ? {
                exposure: String(look.exposure),
                "environment-image": look.environmentUrl ?? "neutral",
                ...(look.camera
                  ? {
                      "camera-orbit": look.camera.orbit,
                      "camera-target": look.camera.target,
                      "field-of-view": `${look.camera.fov}deg`,
                    }
                  : {}),
              }
            : {})}
          {...(arActive
            ? {
                ar: true,
                "ar-modes": arModes(config),
                ...(iosSrc ? { "ios-src": iosSrc } : {}),
                "ar-scale": config.scale,
                "ar-placement": config.placement,
              }
            : {})}
          style={{ width: "100%", height: "100%", background: look?.background ?? "transparent" }}
        >
          {arActive && arButton}
          {arActive && !arButton && (
            <button
              slot="ar-button"
              type="button"
              onClick={(event) => {
                // Android: Google Scene Viewer through ARCore; model-viewer's AR inside Chrome where it crashed.
                if (device?.platform !== "android" || sceneViewerFailedHere()) return;
                event.stopPropagation();
                const pageUrl = window.location.href.split("#")[0];
                openSceneViewer(sceneViewerIntent({ glbUrl: src, title: alt, pageUrl, scale: config.scale, placement: config.placement }), () => undefined);
              }}
              className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ar px-5 py-3 text-sm font-semibold text-ar-foreground shadow-lg shadow-ar/30 outline-none focus-visible:ring-4 focus-visible:ring-ar/30"
            >
              <ScanLine className="size-4" aria-hidden />
              View in your space
            </button>
          )}
        </model-viewer>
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
