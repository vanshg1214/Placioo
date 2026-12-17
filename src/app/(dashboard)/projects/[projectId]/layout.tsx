import { WorkspaceShell } from "@/components/projects/workspace/workspace-shell";

export default async function ProjectLayout({
  children,
  params,
}: LayoutProps<"/projects/[projectId]">) {
  const { projectId } = await params;
  return <WorkspaceShell projectId={projectId}>{children}</WorkspaceShell>;
}
