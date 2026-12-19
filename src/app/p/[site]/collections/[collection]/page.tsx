import type { Metadata } from "next";

import { PublicCataloguePage } from "@/components/share/public/catalogue-page";
import { collectionMetadata, getCollectionSnapshot } from "@/lib/share/server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/p/[site]/collections/[collection]">): Promise<Metadata> {
  const { site, collection } = await params;
  return collectionMetadata(site, collection);
}

/** A collection's optional catalogue page (only when the owner made one). */
export default async function CollectionRoute({ params }: PageProps<"/p/[site]/collections/[collection]">) {
  const { site, collection } = await params;
  const initial = await getCollectionSnapshot(site, collection);
  return <PublicCataloguePage brand={site.toLowerCase()} collection={collection.toLowerCase()} initial={initial} />;
}
