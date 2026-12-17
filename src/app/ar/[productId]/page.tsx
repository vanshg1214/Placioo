import type { Metadata } from "next";

import { ArLaunchView } from "@/components/ar/ar-launch-view";

export const metadata: Metadata = { title: "View in AR" };

export default async function ArLaunchPage({ params }: PageProps<"/ar/[productId]">) {
  const { productId } = await params;
  return <ArLaunchView productId={productId} />;
}
