import type { Metadata } from "next";

import { ArIndexView } from "@/components/ar/ar-index-view";

export const metadata: Metadata = { title: "AR Experiences" };

export default async function ProjectArPage({ params }: PageProps<"/projects/[projectId]/ar">) {
  const { projectId } = await params;
  return <ArIndexView projectId={projectId} />;
}
