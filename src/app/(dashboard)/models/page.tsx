import type { Metadata } from "next";

import { ModelLibraryView } from "@/components/products/model-library-view";

export const metadata: Metadata = { title: "3D Models" };

export default function ModelsPage() {
  return <ModelLibraryView />;
}
