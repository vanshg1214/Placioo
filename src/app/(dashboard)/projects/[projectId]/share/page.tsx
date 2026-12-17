import type { Metadata } from "next";

import { ShareView } from "@/components/share/share-view";

export const metadata: Metadata = { title: "Share" };

export default async function ProjectSharePage({ params }: PageProps<"/projects/[projectId]/share">) {
  const { projectId } = await params;
  return <ShareView projectId={projectId} />;
}
