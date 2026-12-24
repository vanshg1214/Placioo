"use client";

import { ScanLine, X } from "lucide-react";
import { useEffect, useState } from "react";

import { useDevice } from "@/hooks/use-device";
import { toShareData } from "@/lib/share/share-data";
import { askHostForAr, listenForHost, onHostArRetry } from "@/lib/share/host-bridge";
import { startNativeAr } from "@/lib/share/start-ar";
import { findSharedProduct, type ShareSnapshot } from "@/lib/catalog/snapshot";
import { PublicLoading } from "./public-states";
import { publicThemeStyle } from "./public-theme";
import { useSharedViewer } from "./shared-viewer";
import { useProductTracking } from "./use-product-tracking";
import { getBackend } from "@/lib/data";
import { usePublicData } from "./use-public-snapshot";

export interface EmbedOptions {
  /** Show the AR button inside the viewer. */
  ar: boolean;
  /** Turn slowly until the visitor touches it. */
  rotate: boolean;
  /** Let the host page show through instead of the product's background colour. */
  transparent: boolean;
}

/**
 * The 3D viewer alone, filling its frame, for an iframe on another website.
 * Its AR button opens the phone's AR app directly (computers get a QR code).
 */
export function EmbedView({
  brand,
  productSlug,
  initial,
  options,
}: {
  brand: string;
  productSlug: string;
  initial: ShareSnapshot | null | undefined;
  options: EmbedOptions;
}) {
  const snapshot = usePublicData(["product", brand, productSlug], initial, () => getBackend().publish.getBrandProduct(brand, productSlug));
  if (snapshot === undefined) return <PublicLoading />;
  const product = snapshot && findSharedProduct(snapshot, productSlug);
  if (!snapshot || !product) {
    return <div className="flex h-dvh items-center justify-center p-4 text-center text-sm text-[#71717a]">This product isn&apos;t available.</div>;
  }
  return <EmbedFrame snapshot={snapshot} productSlug={productSlug} options={options} />;
}

function EmbedFrame({ snapshot, productSlug, options }: { snapshot: ShareSnapshot; productSlug: string; options: EmbedOptions }) {
  const product = findSharedProduct(snapshot, productSlug)!;
  const device = useDevice();
  const [qr, setQr] = useState(false);
  const { viewer, element } = useSharedViewer(product, { className: "size-full bg-transparent", autoRotate: options.rotate });
  const onArStart = useProductTracking(snapshot.site.brand.slug, product.slug, "embed", element);
  const data = typeof window === "undefined" ? null : toShareData(snapshot, product, window.location.origin);
  useEffect(listenForHost, []);
  const [retry, setRetry] = useState(false);
  useEffect(() => onHostArRetry(() => setRetry(true)), []);

  function startAr() {
    if (!device || !data) return;
    setRetry(false);
    const ar = data.ar;
    if (device.platform === "android" && ar && askHostForAr({ androidUrl: ar.androidUrl, modelUrl: ar.modelUrl, placement: ar.placement, scale: ar.scale, pageUrl: data.pageUrl })) {
      return onArStart();
    }
    const result = startNativeAr(data, device.platform);
    if (result === "qr") setQr(true);
    if (result === "started") onArStart(); // the product page counts its own
  }

  return (
    <div
      data-public
      className="relative h-dvh w-full overflow-hidden"
      style={{ ...publicThemeStyle(snapshot), background: options.transparent ? "transparent" : (product.viewer.background ?? "transparent") }}
    >
      {viewer}
      {options.ar && product.ar && (
        <button
          type="button"
          onClick={startAr}
          className="absolute bottom-3 left-1/2 flex h-10 -translate-x-1/2 items-center gap-2 rounded-full bg-[var(--pub-accent)] px-4 text-sm font-semibold whitespace-nowrap text-[var(--pub-accent-text)] shadow-[0_4px_14px_-4px_rgba(0,0,0,0.35)] outline-none hover:brightness-110 focus-visible:ring-4 focus-visible:ring-[var(--pub-accent)]/25"
        >
          <ScanLine className="size-4" aria-hidden />
          {snapshot.site.arLabel}
        </button>
      )}
      {retry && (
        <p role="status" className="absolute inset-x-3 top-3 rounded-lg bg-black/75 px-3 py-2 text-center text-[0.8125rem] leading-snug text-white">
          Google&apos;s AR viewer doesn&apos;t work on this phone yet. Tap “{snapshot.site.arLabel}” again to see it in your room in the browser.
        </p>
      )}
      {qr && data && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/35 p-4" onClick={() => setQr(false)}>
          <div
            role="dialog"
            aria-label="Scan to view in AR"
            className="relative flex max-w-xs items-center gap-4 rounded-xl bg-white p-4 text-[#18181b] shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a same-site SVG */}
            <img src={data.qrUrl} alt="QR code that opens this product on a phone" className="size-28 shrink-0 rounded-md border border-black/10" />
            <div className="pr-4">
              <p className="text-sm font-semibold">Scan to view in AR</p>
              <p className="mt-1 text-[0.8125rem] leading-relaxed text-[#52525b]">Point your phone&apos;s camera at the code. AR runs on phones and tablets.</p>
            </div>
            <button
              type="button"
              onClick={() => setQr(false)}
              aria-label="Close"
              className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-md text-[#71717a] hover:bg-[#f4f4f5]"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
