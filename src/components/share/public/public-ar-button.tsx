"use client";

import { ScanLine, X } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

import type { ModelViewerElement } from "@/components/ar/ar-viewer";
import { useDevice } from "@/hooks/use-device";
import { describeArSupport } from "@/lib/ar/device";
import type { SharedProduct } from "@/lib/catalog/snapshot";
import { cn } from "@/lib/utils";
import { noteSceneViewerFallback, openSceneViewer, sceneViewerFailedHere } from "@/lib/ar/scene-viewer-backup";
import { sceneViewerIntent } from "@/lib/share/ar-links";
import { askHostForAr, listenForHost, onHostArRetry } from "@/lib/share/host-bridge";
import { qrTargetUrl } from "@/lib/share/qr-target";

/* eslint-disable @next/next/no-img-element -- a generated data: URL needs no optimisation */

/**
 * The one button a shared product has: it starts AR.
 *
 *  - Android: our own AR for products that stand on the floor (steadier than the
 *    viewer's), else the viewer's. Inside another website, the product page opens
 *    first, because a frame can't use the camera.
 *  - iPhone: AR Quick Look.
 *  - Computer: shows a QR code to scan with a phone.
 *  - Phone that can't (in-app browser, old device): says why and what to do.
 */
export function PublicArButton({
  product,
  label,
  viewer,
  canActivate,
  pageUrl,
  highlight,
  className,
  onStart,
}: {
  product: SharedProduct;
  label: string;
  /** The product's viewer, which actually starts AR. */
  viewer: ModelViewerElement | null;
  canActivate: boolean | null;
  /** This product's public page: what the QR code opens. */
  pageUrl: string;
  /** Draw attention to it (the visitor arrived from a QR code or an AR button elsewhere). */
  highlight?: boolean;
  className?: string;
  /** Called when AR actually starts on this device. */
  onStart?: () => void;
}) {
  const device = useDevice();
  const [panel, setPanel] = useState<"qr" | "help" | "retry" | null>(null);
  useEffect(listenForHost, []);
  useEffect(() => noteSceneViewerFallback(window.location.search), []);
  useEffect(() => onHostArRetry(() => setPanel("retry")), []);
  if (!product.ar) return null;

  const support = device ? describeArSupport({ device, arEnabled: true, hasArModel: true, canActivateAr: canActivate }) : null;
  const help =
    panel === "retry"
      ? { title: "Google's AR viewer closed", message: `It doesn't work on this phone yet. Tap “${label}” again to see it in your room in the browser.` }
      : support;

  async function start() {
    if (!support) return;
    const ar = product.ar;
    if (device?.platform === "android" && support.state === "ready" && ar) {
      // Google Scene Viewer through ARCore; AR inside Chrome (below) on phones where it crashed.
      const androidUrl = sceneViewerIntent({ glbUrl: product.model.url, title: product.name, pageUrl, scale: ar.scale, placement: ar.placement });
      if (window.self !== window.top) {
        // On a brand's website its page opens AR, else the product page opens.
        if (askHostForAr({ androidUrl, modelUrl: product.model.url, placement: ar.placement, scale: ar.scale, pageUrl })) return onStart?.();
        window.open(`${pageUrl}?ar=1`, "_blank", "noopener");
        return;
      }
      if (!sceneViewerFailedHere()) {
        setPanel(null);
        onStart?.();
        openSceneViewer(androidUrl, () => setPanel("retry"));
        return;
      }
    }
    if (support.state === "scan") return setPanel("qr");
    // Ask the viewer itself too: a quick tap can come before its answer has reached this button.
    if (support.state === "ready" && (canActivate || viewer?.canActivateAR) && viewer?.activateAR) {
      onStart?.();
      void viewer.activateAR();
      return;
    }
    setPanel("help");
  }

  return (
    <div className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => void start()}
        className={cn(
          "flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--pub-accent)] px-5 text-[0.9375rem] font-semibold text-[var(--pub-accent-text)] outline-none transition-[filter,box-shadow] hover:brightness-110 focus-visible:ring-4 focus-visible:ring-[var(--pub-accent)]/25",
          highlight && "ring-4 ring-[var(--pub-accent)]/20",
        )}
      >
        <ScanLine className="size-[1.125rem]" aria-hidden />
        {label}
      </button>

      {panel && support && help && (
        <div
          role="dialog"
          aria-label={panel === "qr" ? support.title : help.title}
          className="absolute inset-x-0 top-full z-20 mt-2 rounded-xl border border-black/10 bg-white p-4 text-[#18181b] shadow-[0_12px_32px_-8px_rgba(0,0,0,0.25)]"
        >
          <button
            type="button"
            onClick={() => {
              setPanel(null);
            }}
            aria-label="Close"
            className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-md text-[#71717a] hover:bg-[#f4f4f5]"
          >
            <X className="size-4" aria-hidden />
          </button>
          {panel === "qr" ? (
            <div className="flex items-center gap-4">
              <Qr url={pageUrl} />
              <div className="min-w-0 pr-4">
                <p className="text-sm font-semibold">{support.title}</p>
                <p className="mt-1 text-[0.8125rem] leading-relaxed text-[#52525b]">Point your phone&apos;s camera at the code, then tap “{label}”.</p>
              </div>
            </div>
          ) : (
            <div className="pr-6">
              <p className="text-sm font-semibold">{help.title}</p>
              <p className="mt-1 text-[0.8125rem] leading-relaxed text-[#52525b]">{help.message}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Qr({ url }: { url: string }) {
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qrTargetUrl(url), { margin: 1, width: 220, color: { dark: "#0a0a0b", light: "#ffffff" } })
      .then((data) => !cancelled && setImage(data))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [url]);
  return (
    <div className="size-28 shrink-0 rounded-lg border border-black/10 bg-white p-1">
      {image && <img src={image} alt="QR code that opens this product on a phone" className="size-full" />}
    </div>
  );
}
