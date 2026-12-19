import type { Metadata } from "next";

import { BrandCollections } from "@/components/brands/brand-collections";

export const metadata: Metadata = { title: "Brand" };

export default async function BrandPage({ params }: PageProps<"/brands/[brandId]">) {
  const { brandId } = await params;
  return <BrandCollections brandId={brandId} />;
}
