"use client";

import { ArrowLeft, PackageX } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppearance } from "@/hooks/use-editor-data";
import { useModelUrl, useProduct } from "@/hooks/use-products";
import { useProject } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { createDefaultConfig } from "@/lib/editor/schema";
import { EditorWorkspace } from "./editor-workspace";

/** Loads everything the editor needs, then hands over to the workspace. */
export function EditorView({ projectId, productId }: { projectId: string; productId: string }) {
  const product = useProduct(productId);
  const project = useProject(projectId);
  const appearance = useAppearance(productId);
  const modelUrl = useModelUrl(productId, product.data?.model?.id);

  const backHref = ROUTES.projectEditor(projectId);

  const error = product.error ?? appearance.error ?? modelUrl.error;
  if (error) {
    return (
      <QueryError
        error={error}
        title="Couldn't open the editor"
        onRetry={() => {
          void product.refetch();
          void appearance.refetch();
          void modelUrl.refetch();
        }}
      />
    );
  }

  if (product.isPending || appearance.isPending || (product.data?.model && modelUrl.isPending)) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Opening editor">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-[60vh] w-full rounded-2xl" />
      </div>
    );
  }

  if (!product.data || product.data.projectId !== projectId || !product.data.model || !modelUrl.data) {
    return (
      <EmptyState
        icon={PackageX}
        title="Nothing to edit here"
        description="This product doesn't exist, or it has no 3D model yet."
        action={
          <Button render={<Link href={backHref} />} nativeButton={false}>
            <ArrowLeft /> Back to the editor
          </Button>
        }
      />
    );
  }

  return (
    <EditorWorkspace
      // A different product (or a replaced model) is a different document.
      key={`${productId}:${product.data.model.id}`}
      projectId={projectId}
      productId={productId}
      projectName={project.data?.name ?? null}
      productName={product.data.name}
      triangles={product.data.model.stats.triangles}
      modelUrl={modelUrl.data}
      initialConfig={appearance.data?.config ?? createDefaultConfig()}
      backHref={backHref}
    />
  );
}
