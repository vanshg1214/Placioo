import type { Metadata } from "next";

import { BrandWebsiteEditor } from "@/components/brands/website/website-editor";

export const metadata: Metadata = { title: "Brand website" };

export default async function BrandWebsitePage({ params }: PageProps<"/brands/[brandId]/website">) {
  const { brandId } = await params;
  return <BrandWebsiteEditor brandId={brandId} />;
}
