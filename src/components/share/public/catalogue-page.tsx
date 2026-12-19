"use client";

import { PUBLIC_ROUTES } from "@/lib/constants";
import type { ShareSnapshot, SharedProduct } from "@/lib/catalog/snapshot";
import { cn } from "@/lib/utils";
import { PublicArButton } from "./public-ar-button";
import { PublicLoading, PublicNotFound } from "./public-states";
import { formatPrice, publicThemeStyle } from "./public-theme";
import { useSharedViewer } from "./shared-viewer";
import { useProductTracking } from "./use-product-tracking";
import { getBackend } from "@/lib/data";
import { usePublicData } from "./use-public-snapshot";

/** A collection's optional catalogue page: a heading, an intro, then each product with its 3D view and AR button. */
export function PublicCataloguePage({
  brand,
  collection,
  initial,
}: {
  brand: string;
  collection: string;
  initial: ShareSnapshot | null | undefined;
}) {
  const snapshot = usePublicData(["collection", brand, collection], initial, () =>
    getBackend().publish.getBrandCollection(brand, collection),
  );
  if (snapshot === undefined) return <PublicLoading />;
  if (!snapshot?.catalogue) return <PublicNotFound local={initial === undefined} />;
  return <CatalogueView snapshot={snapshot} />;
}

/** The catalogue itself. Also used for the live preview while editing (`preview` turns links off). */
export function CatalogueView({ snapshot, preview = false }: { snapshot: ShareSnapshot; preview?: boolean }) {
  const catalogue = snapshot.catalogue!;
  const byId = new Map(snapshot.products.map((product) => [product.id, product]));
  const products = catalogue.productIds.flatMap((id) => byId.get(id) ?? []);

  return (
    <div data-public className={cn(!preview && "min-h-dvh")} style={publicThemeStyle(snapshot)}>
      <header className="mx-auto max-w-6xl px-5 pt-14 pb-10 sm:px-8 sm:pt-20">
        {preview ? (
          <p className="mb-6 text-sm font-semibold opacity-70">{snapshot.site.brand.name}</p>
        ) : (
          <a href={PUBLIC_ROUTES.brand(snapshot.site.brand.slug)} className="mb-6 inline-block text-sm font-semibold opacity-70 hover:opacity-100">
            {snapshot.site.brand.name}
          </a>
        )}
        <h1 className="max-w-3xl text-[2rem] leading-[1.1] font-semibold tracking-[-0.025em] sm:text-[2.75rem]">
          {catalogue.heading || snapshot.site.name}
        </h1>
        {catalogue.intro && <p className="mt-4 max-w-2xl text-base leading-relaxed whitespace-pre-line opacity-70">{catalogue.intro}</p>}
      </header>

      <main
        className={cn(
          "mx-auto max-w-6xl px-5 pb-16 sm:px-8",
          catalogue.layout === "grid" && "grid gap-x-6 gap-y-10 sm:grid-cols-2",
          catalogue.layout === "grid" && catalogue.columns >= 3 && "lg:grid-cols-3",
          catalogue.layout === "grid" && catalogue.columns === 4 && "xl:grid-cols-4",
          catalogue.layout === "list" && "space-y-6",
          catalogue.layout === "showcase" && "space-y-16",
        )}
      >
        {products.map((product) => (
          <CatalogueItem key={product.id} product={product} snapshot={snapshot} preview={preview} />
        ))}
        {products.length === 0 && <p className="opacity-60">No products to show yet.</p>}
      </main>
    </div>
  );
}

function CatalogueItem({ product, snapshot, preview }: { product: SharedProduct; snapshot: ShareSnapshot; preview: boolean }) {
  const catalogue = snapshot.catalogue!;
  const { viewer, element, canActivate } = useSharedViewer(product, { className: "size-full bg-transparent" });
  // The editor's preview isn't a visit.
  const onArStart = useProductTracking(snapshot.site.brand.slug, product.slug, "link", element, !preview);
  const price = catalogue.showPrice ? formatPrice(product.price, product.currency) : null;
  const href = PUBLIC_ROUTES.product(snapshot.site.brand.slug, product.slug);
  const pageUrl = typeof window === "undefined" ? "" : `${window.location.origin}${href}`;
  const layout = catalogue.layout;

  const frame = (
    <div
      className={cn("overflow-hidden rounded-2xl", layout === "showcase" ? "aspect-[16/10]" : "aspect-square")}
      style={{ background: product.viewer.background ?? "var(--pub-surface)" }}
    >
      {viewer}
    </div>
  );
  const details = (
    <div className={cn(layout === "grid" ? "mt-4" : "min-w-0")}>
      <h2 className={cn("font-semibold tracking-[-0.01em]", layout === "showcase" ? "text-2xl" : "text-lg")}>
        {preview ? product.name : <a href={href} className="hover:opacity-70">{product.name}</a>}
      </h2>
      {price && <p className="mt-1 font-medium opacity-80">{price}</p>}
      {product.description && (
        <p className={cn("mt-2 text-[0.9375rem] leading-relaxed opacity-70", layout === "grid" && "line-clamp-3")}>{product.description}</p>
      )}
      <PublicArButton
        product={product}
        label={snapshot.site.arLabel}
        viewer={element}
        canActivate={canActivate}
        pageUrl={pageUrl}
        onStart={onArStart}
        className={cn("mt-4", layout === "grid" ? "w-full" : "max-w-xs")}
      />
    </div>
  );

  if (layout === "grid") {
    return (
      <article>
        {frame}
        {details}
      </article>
    );
  }
  return (
    <article
      className={cn(
        "grid items-center gap-6",
        layout === "list" && "rounded-2xl bg-[var(--pub-surface)] p-4 sm:grid-cols-[16rem_1fr] sm:p-5",
        layout === "showcase" && "lg:grid-cols-[1.4fr_1fr] lg:gap-12",
      )}
    >
      {frame}
      {details}
    </article>
  );
}
