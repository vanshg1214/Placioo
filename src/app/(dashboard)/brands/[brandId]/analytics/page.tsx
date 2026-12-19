import type { Metadata } from "next";

import { BrandAnalytics } from "@/components/brands/analytics/brand-analytics";

export const metadata: Metadata = { title: "Brand analytics" };

export default async function BrandAnalyticsPage({ params }: PageProps<"/brands/[brandId]/analytics">) {
  const { brandId } = await params;
  return <BrandAnalytics brandId={brandId} />;
}
