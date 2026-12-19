import type { Metadata } from "next";

import { BrandShareView } from "@/components/brands/brand-share-view";

export const metadata: Metadata = { title: "Share brand" };

export default async function BrandSharePage({ params }: PageProps<"/brands/[brandId]/share">) {
  const { brandId } = await params;
  return <BrandShareView brandId={brandId} />;
}
