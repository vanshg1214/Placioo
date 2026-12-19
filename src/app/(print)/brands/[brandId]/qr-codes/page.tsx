import type { Metadata } from "next";

import { BrandQrSheet } from "@/components/delivery/brand-qr-sheet";

export const metadata: Metadata = { title: "QR codes to print" };

export default async function BrandQrCodesPage({ params }: PageProps<"/brands/[brandId]/qr-codes">) {
  const { brandId } = await params;
  return <BrandQrSheet brandId={brandId} />;
}
