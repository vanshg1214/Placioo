import type { Metadata } from "next";

import { BrandSettings } from "@/components/brands/brand-settings";

export const metadata: Metadata = { title: "Brand settings" };

export default async function BrandSettingsPage({ params }: PageProps<"/brands/[brandId]/settings">) {
  const { brandId } = await params;
  return <BrandSettings brandId={brandId} />;
}
