import type { Metadata } from "next";

import { ProductsView } from "@/components/products/products-view";

export const metadata: Metadata = { title: "Products" };

export default async function ProjectProductsPage({
  params,
}: PageProps<"/projects/[projectId]/products">) {
  const { projectId } = await params;
  return <ProductsView projectId={projectId} />;
}
