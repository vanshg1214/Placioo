import type { Metadata } from "next";

import { CollectionWidget } from "@/components/share/public/collection-widget";
import { getCollectionSnapshot } from "@/lib/share/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: true } };

/**
 * A whole collection for an <iframe> (or the embed script) on someone else's
 * website: product pictures in a grid; each opens in 3D with its AR button.
 * Options in the address: ?cols=2|3|4, ?price=0 hides prices, ?bg=transparent.
 */
export default async function CollectionEmbedRoute({ params, searchParams }: PageProps<"/embed/[site]/collections/[collection]">) {
  const [{ site, collection }, query] = await Promise.all([params, searchParams]);
  const initial = await getCollectionSnapshot(site, collection);
  const cols = Number(query.cols);
  return (
    <CollectionWidget
      brand={site.toLowerCase()}
      collection={collection.toLowerCase()}
      initial={initial}
      options={{ columns: cols === 2 || cols === 4 ? cols : 3, showPrices: query.price !== "0", transparent: query.bg === "transparent" }}
    />
  );
}
