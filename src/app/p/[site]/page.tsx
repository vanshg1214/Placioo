import type { Metadata } from "next";

import { PublicBrandPage } from "@/components/share/public/brand-page";
import { brandMetadata, getBrandSite } from "@/lib/share/server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/p/[site]">): Promise<Metadata> {
  const { site } = await params;
  return brandMetadata(site);
}

/** A brand's page: its live collections and their products. */
export default async function BrandRoute({ params }: PageProps<"/p/[site]">) {
  const { site } = await params;
  const initial = await getBrandSite(site);
  return <PublicBrandPage brand={site.toLowerCase()} initial={initial} />;
}
