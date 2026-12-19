import type { Metadata } from "next";

import { ProjectSettings } from "@/components/projects/workspace/project-settings";

export const metadata: Metadata = { title: "Collection settings" };

export default async function ProjectSettingsPage({
  params,
}: PageProps<"/projects/[projectId]/settings">) {
  const { projectId } = await params;
  return <ProjectSettings projectId={projectId} />;
}
