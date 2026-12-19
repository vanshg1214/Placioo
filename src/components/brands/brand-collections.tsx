"use client";

import { FolderPlus } from "lucide-react";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { CreateProjectButton } from "@/components/projects/create-project-button";
import { ProjectGrid, ProjectGridSkeleton } from "@/components/projects/project-grid";
import { useProjects } from "@/hooks/use-projects";

/** The brand's collections. */
export function BrandCollections({ brandId }: { brandId: string }) {
  const { data, isPending, isError, error, refetch } = useProjects();
  const collections = (data ?? []).filter((project) => project.brandId === brandId);

  if (isError) return <QueryError error={error} onRetry={() => refetch()} title="Couldn't load the collections" />;
  if (isPending) return <ProjectGridSkeleton />;

  if (collections.length === 0) {
    return (
      <EmptyState
        icon={FolderPlus}
        title="No collections yet"
        description="A collection groups products, for example “Bathroom 2026” or “Taps”. Add one, then upload its 3D models."
        action={<CreateProjectButton brandId={brandId} label="Create the first collection" />}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {collections.length === 1 ? "1 collection" : `${collections.length} collections`}
        </p>
        <CreateProjectButton brandId={brandId} />
      </div>
      <ProjectGrid projects={collections} />
    </div>
  );
}
