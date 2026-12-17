import type { Metadata } from "next";

import { ArProductView } from "@/components/ar/ar-product-view";

export const metadata: Metadata = { title: "AR setup" };

export default async function ProductArPage({
  params,
}: PageProps<"/projects/[projectId]/ar/[productId]">) {
  const { projectId, productId } = await params;
  return <ArProductView projectId={projectId} productId={productId} />;
}
