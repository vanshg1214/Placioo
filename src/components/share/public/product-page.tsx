"use client";

import { APP_NAME, PUBLIC_ROUTES } from "@/lib/constants";
import { findSharedProduct, type ShareSnapshot } from "@/lib/catalog/snapshot";
import { PublicArButton } from "./public-ar-button";
import { PublicLoading, PublicNotFound } from "./public-states";
import { formatPrice, publicThemeStyle } from "./public-theme";
import { useSharedViewer } from "./shared-viewer";
import { useProductTracking } from "./use-product-tracking";
import { getBackend } from "@/lib/data";
import { usePublicData } from "./use-public-snapshot";

/**
 * A shared product's own page: what a link or QR code opens. Phone first: the
 * model, the name, the price and one big button that starts AR.
 */
export function PublicProductPage({
  brand,
  productSlug,
  initial,
  arIntent,
  source,
}: {
  brand: string;
  productSlug: string;
  initial: ShareSnapshot | null | undefined;
  /** Arrived from a QR code or an AR button elsewhere. */
  arIntent: boolean;
  /** How the visitor got here, for analytics. */
  source: "link" | "qr";
}) {
  const snapshot = usePublicData(["product", brand, productSlug], initial, () => getBackend().publish.getBrandProduct(brand, productSlug));
  if (snapshot === undefined) return <PublicLoading />;
  const product = snapshot && findSharedProduct(snapshot, productSlug);
  if (!snapshot || !product) return <PublicNotFound local={initial === undefined} />;
  return <ProductView snapshot={snapshot} productSlug={productSlug} arIntent={arIntent} source={source} />;
}

function ProductView({
  snapshot,
  productSlug,
  arIntent,
  source,
}: {
  snapshot: ShareSnapshot;
  productSlug: string;
  arIntent: boolean;
  source: "link" | "qr";
}) {
  const product = findSharedProduct(snapshot, productSlug)!;
  const { viewer, element, canActivate } = useSharedViewer(product, { className: "size-full bg-transparent" });
  const onArStart = useProductTracking(snapshot.site.brand.slug, product.slug, source, element);
  const price = snapshot.catalogue?.showPrice === false ? null : formatPrice(product.price, product.currency);
  const pageUrl = typeof window === "undefined" ? "" : `${window.location.origin}${PUBLIC_ROUTES.product(snapshot.site.brand.slug, product.slug)}`;

  return (
    <div data-public className="min-h-dvh" style={publicThemeStyle(snapshot)}>
      <header className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5 sm:px-8">
        <a href={PUBLIC_ROUTES.brand(snapshot.site.brand.slug)} className="text-sm font-semibold hover:opacity-70">
          {snapshot.site.brand.name}
        </a>
        {snapshot.catalogue && (
          <a
            href={PUBLIC_ROUTES.collection(snapshot.site.brand.slug, snapshot.site.slug)}
            className="truncate pl-4 text-sm opacity-70 hover:opacity-100"
          >
            {snapshot.catalogue.heading || snapshot.site.name}
          </a>
        )}
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-5 pb-10 sm:px-8 lg:grid-cols-[1.35fr_1fr] lg:items-center lg:gap-12 lg:pb-16">
        <div
          className="aspect-square w-full overflow-hidden rounded-2xl lg:aspect-[5/4]"
          style={{ background: product.viewer.background ?? "var(--pub-surface)" }}
        >
          {viewer}
        </div>

        <div className="lg:py-8">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.02em] sm:text-[2rem]">{product.name}</h1>
          {price && <p className="mt-2 text-lg font-medium opacity-80">{price}</p>}
          {product.description && (
            <p className="mt-4 max-w-prose text-[0.9375rem] leading-relaxed whitespace-pre-line opacity-75">{product.description}</p>
          )}
          <PublicArButton
            product={product}
            label={snapshot.site.arLabel}
            viewer={element}
            canActivate={canActivate}
            pageUrl={pageUrl}
            highlight={arIntent}
            onStart={onArStart}
            className="mt-7 max-w-sm"
          />
          {product.ar && (
            <p className="mt-3 text-xs opacity-55">
              {product.ar.scale === "fixed" ? "Shown at its real size." : "Pinch to resize once it's placed."} No app needed.
            </p>
          )}
        </div>
      </main>

      <footer className="pb-6 text-center text-[0.6875rem] opacity-45">3D and AR by {APP_NAME}</footer>
    </div>
  );
}
