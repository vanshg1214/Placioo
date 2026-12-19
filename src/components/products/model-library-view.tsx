"use client";

import { useQueries } from "@tanstack/react-query";
import { Box, FolderPlus } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { CreateProjectButton } from "@/components/projects/create-project-button";
import { Button } from "@/components/ui/button";
import { productKeys } from "@/hooks/use-products";
import { useProjects } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { getBackend } from "@/lib/data";
import { pluralize } from "@/lib/utils/format";
import { ProductCard, ProductGridSkeleton } from "./product-card";

/** Every product across all projects, grouped by project. */
export function ModelLibraryView() {
  const { data: projects, isPending, isError, error, refetch } = useProjects();

  // One cached query per project — the same keys the project's own Products page uses.
  const productQueries = useQueries({
    queries: (projects ?? []).map((project) => ({
      queryKey: productKeys.list(project.id),
      queryFn: () => getBackend().products.list(project.id),
    })),
  });

  const sections = (projects ?? []).map((project, index) => ({
    project,
    products: productQueries[index]?.data ?? [],
    loading: productQueries[index]?.isPending ?? true,
  }));
  const withModels = sections.filter((section) => section.products.length > 0);
  const stillLoading = sections.some((section) => section.loading);

  return (
    <div className="space-y-8">
      <PageHeader title="3D Models" description="Every product and model across your brands and collections, in one library." />

      {isError ? (
        <QueryError error={error} onRetry={() => refetch()} title="Couldn't load your library" />
      ) : isPending || (stillLoading && withModels.length === 0) ? (
        <ProductGridSkeleton />
      ) : (projects ?? []).length === 0 ? (
        <EmptyState
          icon={FolderPlus}
          title="No collections yet"
          description="Create a brand and a collection first, then upload models into it."
          action={<CreateProjectButton label="Create your first collection" />}
        />
      ) : withModels.length === 0 ? (
        <EmptyState
          icon={Box}
          title="No models uploaded yet"
          description="Open a collection and upload a GLB or GLTF file to see it here."
          action={
            <Button render={<Link href={ROUTES.brands} />} nativeButton={false}>
              Go to brands
            </Button>
          }
        />
      ) : (
        withModels.map(({ project, products }) => (
          <section key={project.id} aria-labelledby={`library-${project.id}`} className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 id={`library-${project.id}`} className="text-base font-semibold">
                {project.name} <span className="font-normal text-muted-foreground">· {pluralize(products.length, "product")}</span>
              </h2>
              <Button variant="ghost" size="sm" render={<Link href={ROUTES.projectProducts(project.id)} />} nativeButton={false}>
                Manage
              </Button>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} category={undefined} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
