import type { Metadata } from "next";

import { ShareIndexView } from "@/components/share/share-index-view";

export const metadata: Metadata = { title: "Share & embed" };

export default function SharePage() {
  return <ShareIndexView />;
}
