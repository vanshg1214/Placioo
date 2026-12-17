import type { Metadata } from "next";

import { EditorIndexView } from "@/components/editor/editor-index-view";

export const metadata: Metadata = { title: "3D Editor" };

export default async function ProjectEditorPage({ params }: PageProps<"/projects/[projectId]/editor">) {
  const { projectId } = await params;
  return <EditorIndexView projectId={projectId} />;
}
