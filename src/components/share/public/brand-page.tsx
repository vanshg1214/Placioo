"use client";

import { Box } from "lucide-react";

import type { BrandSite, ShareSnapshot } from "@/lib/catalog/snapshot";
import { APP_NAME, PUBLIC_ROUTES } from "@/lib/constants";
import { getBackend } from "@/lib/data";
import { PublicLoading, PublicNotFound } from "./public-states";
import { formatPrice } from "./public-theme";
import { usePublicData } from "./use-public-snapshot";

/**
 * A brand's page: its name, then each live collection with its products. Every
 * product opens its own page (3D view and AR button). Kept light on purpose:
 * pictures here, 3D on the product page.
 */
export function PublicBrandPage({ brand, initial }: { brand: string; initial: BrandSite | null | undefined }) {
  const site = usePublicData(["brand", brand], initial, () => getBackend().publish.getBrandSite(brand));
  if (site === undefined) return <PublicLoading />;
  if (!site) return <PublicNotFound local={initial === undefined} title="This page isn’t available" />;
  return <BrandView site={site} />;
}

function BrandView({ site }: { site: BrandSite }) {
  const collections = site.collections.filter((collection) => collection.products.length > 0);

  return (
    <div data-public className="min-h-dvh bg-white text-[#18181b]">
      <header className="mx-auto max-w-6xl px-5 pt-14 pb-10 sm:px-8 sm:pt-20">
        <h1 className="max-w-3xl text-[2rem] leading-[1.1] font-semibold tracking-[-0.025em] sm:text-[2.75rem]">{site.brand.name}</h1>
        {site.brand.description && (
          <p className="mt-4 max-w-2xl text-base leading-relaxed whitespace-pre-line text-[#52525b]">{site.brand.description}</p>
        )}
      </header>

      <main className="mx-auto max-w-6xl space-y-14 px-5 pb-16 sm:px-8">
        {collections.map((collection) => (
          <CollectionSection key={collection.site.slug} collection={collection} />
        ))}
        {collections.length === 0 && <p className="text-[#71717a]">No products to show yet.</p>}
      </main>

      <footer className="pb-6 text-center text-[0.6875rem] text-[#a1a1aa]">3D and AR by {APP_NAME}</footer>
    </div>
  );
}

function CollectionSection({ collection }: { collection: ShareSnapshot }) {
  const brand = collection.site.brand.slug;
  const showPrice = collection.catalogue?.showPrice !== false;

  return (
    <section aria-labelledby={`collection-${collection.site.slug}`}>
      <div className="mb-5 flex items-baseline justify-between gap-4 border-b border-[#e4e4e7] pb-3">
        <h2 id={`collection-${collection.site.slug}`} className="text-xl font-semibold tracking-[-0.01em]">
          {collection.site.name}
        </h2>
        {collection.catalogue && (
          <a href={PUBLIC_ROUTES.collection(brand, collection.site.slug)} className="shrink-0 text-sm text-[#52525b] hover:text-[#18181b]">
            View catalogue
          </a>
        )}
      </div>
      <ul className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {collection.products.map((product) => {
          const price = showPrice ? formatPrice(product.price, product.currency) : null;
          return (
            <li key={product.id}>
              <a href={PUBLIC_ROUTES.product(brand, product.slug)} className="group block">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-[#f4f4f5]">
                  {product.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- public files of any size, from storage
                    <img src={product.posterUrl} alt="" loading="lazy" className="size-full object-contain transition-transform group-hover:scale-[1.03]" />
                  ) : (
                    <Box className="size-8 text-[#a1a1aa]" aria-hidden />
                  )}
                </div>
                <p className="mt-3 text-[0.9375rem] font-medium group-hover:opacity-70">{product.name}</p>
                {price && <p className="mt-0.5 text-sm text-[#52525b]">{price}</p>}
                {product.ar && <p className="mt-1 text-xs text-[#71717a]">View in 3D and AR</p>}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
