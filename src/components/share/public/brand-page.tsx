"use client";

import { BrandSiteView } from "@/components/brand-site/brand-site-view";
import type { BrandSite } from "@/lib/catalog/snapshot";
import { getBackend } from "@/lib/data";
import { PublicLoading, PublicNotFound } from "./public-states";
import { usePublicData } from "./use-public-snapshot";

/**
 * A brand's website: its own heading, colours and contact details (set on the
 * brand's Website tab), then each live collection with its products. Every
 * product opens its own page (3D view and AR button).
 */
export function PublicBrandPage({ brand, initial }: { brand: string; initial: BrandSite | null | undefined }) {
  const site = usePublicData(["brand", brand], initial, () => getBackend().publish.getBrandSite(brand));
  if (site === undefined) return <PublicLoading />;
  if (!site) return <PublicNotFound local={initial === undefined} title="This page isn’t available" />;
  return <BrandSiteView site={site} config={site.brand.site} />;
}
