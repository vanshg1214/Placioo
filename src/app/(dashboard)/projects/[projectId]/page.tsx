import type { Metadata } from "next";

import { ProjectOverview } from "@/components/projects/workspace/project-overview";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectOverviewPage({
  params,
}: PageProps<"/projects/[projectId]">) {
  const { projectId } = await params;
  return <ProjectOverview projectId={projectId} />;
}
