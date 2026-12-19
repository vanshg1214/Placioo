"use client";

import { ArrowLeft, FolderX } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrand } from "@/hooks/use-brands";
import { useProject } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { ProjectActionsMenu } from "../project-actions-menu";
import { ProjectStatusBadge } from "../project-status-badge";
import { WorkspaceTabs } from "./workspace-tabs";

/** Frame around every collection page: its brand, header, status, actions and section tabs. */
export function WorkspaceShell({
  projectId,
  children,
}: {
  projectId: string;
  children: React.ReactNode;
}) {
  const { data: project, isPending, isError, error, refetch } = useProject(projectId);
  const brand = useBrand(project?.brandId ?? "");

  if (isError) {
    return <QueryError error={error} onRetry={() => refetch()} title="Couldn't load this collection" />;
  }

  if (isPending) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading collection">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (!project) {
    return (
      <EmptyState
        icon={FolderX}
        title="Collection not found"
        description="It may have been deleted, or it belongs to a different account."
        action={
          <Button render={<Link href={ROUTES.brands} />} nativeButton={false}>
            <ArrowLeft /> Back to brands
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={ROUTES.brand(project.brandId)}
          className="inline-flex items-center gap-1.5 rounded text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-3.5" aria-hidden /> {brand.data?.name ?? "Brand"}
        </Link>

        <div className="mt-3 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-[1.75rem]">
                {project.name}
              </h1>
              <ProjectStatusBadge status={project.status} />
            </div>
            {project.description && (
              <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{project.description}</p>
            )}
          </div>
          <ProjectActionsMenu project={project} afterDeleteHref={ROUTES.brand(project.brandId)} />
        </div>
      </div>

      <WorkspaceTabs projectId={project.id} />
      {children}
    </div>
  );
}
