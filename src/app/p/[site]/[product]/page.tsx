import type { Metadata } from "next";

import { PublicProductPage } from "@/components/share/public/product-page";
import { getProductSnapshot, productMetadata } from "@/lib/share/server";

// Always current: a takedown, an update or a stopped link shows up on the next visit.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/p/[site]/[product]">): Promise<Metadata> {
  const { site, product } = await params;
  return productMetadata(site, product);
}

/** A shared product: what its link and QR code open. */
export default async function SharedProductRoute({ params, searchParams }: PageProps<"/p/[site]/[product]">) {
  const [{ site, product }, query] = await Promise.all([params, searchParams]);
  const initial = await getProductSnapshot(site, product);
  return (
    <PublicProductPage
      brand={site.toLowerCase()}
      productSlug={product.toLowerCase()}
      initial={initial}
      arIntent={query.ar === "1"}
      source={query.src === "qr" ? "qr" : "link"}
    />
  );
}
