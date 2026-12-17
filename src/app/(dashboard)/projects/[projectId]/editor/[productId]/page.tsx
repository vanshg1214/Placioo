import type { Metadata } from "next";

import { EditorView } from "@/components/editor/editor-view";

export const metadata: Metadata = { title: "3D Editor" };

export default async function ProductEditorPage({
  params,
}: PageProps<"/projects/[projectId]/editor/[productId]">) {
  const { projectId, productId } = await params;
  return <EditorView projectId={projectId} productId={productId} />;
}
