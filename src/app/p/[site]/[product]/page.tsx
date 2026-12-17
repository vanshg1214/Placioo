import type { Metadata } from "next";

import { PublicProductPage } from "@/components/share/public/product-page";
import { getPublishedSnapshot, shareMetadata } from "@/lib/share/server";

// Always current: a takedown, an update or a stopped link shows up on the next visit.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/p/[site]/[product]">): Promise<Metadata> {
  const { site, product } = await params;
  return shareMetadata(site, product);
}

/** A shared product: what its link and QR code open. */
export default async function SharedProductRoute({ params, searchParams }: PageProps<"/p/[site]/[product]">) {
  const [{ site, product }, query] = await Promise.all([params, searchParams]);
  const initial = await getPublishedSnapshot(site);
  return <PublicProductPage site={site.toLowerCase()} productSlug={product} initial={initial} arIntent={query.ar === "1"} />;
}
