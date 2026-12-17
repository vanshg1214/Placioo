import type { Metadata } from "next";

import { PublicCataloguePage } from "@/components/share/public/catalogue-page";
import { getPublishedSnapshot, shareMetadata } from "@/lib/share/server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/p/[site]">): Promise<Metadata> {
  const { site } = await params;
  return shareMetadata(site);
}

/** The optional catalogue page of a project (only when the owner made one). */
export default async function CatalogueRoute({ params }: PageProps<"/p/[site]">) {
  const { site } = await params;
  const initial = await getPublishedSnapshot(site);
  return <PublicCataloguePage site={site.toLowerCase()} initial={initial} />;
}
