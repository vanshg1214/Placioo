import type { Metadata } from "next";

import { ProductDetailView } from "@/components/products/product-detail-view";

export const metadata: Metadata = { title: "Product" };

export default async function ProductPage({
  params,
}: PageProps<"/projects/[projectId]/products/[productId]">) {
  const { projectId, productId } = await params;
  return <ProductDetailView projectId={projectId} productId={productId} />;
}
