"use client";

import { ChevronRight, FolderKanban, Share2 } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjects } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { pluralize } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

/* eslint-disable @next/next/no-img-element -- thumbnails are signed/blob URLs */

/** Which projects are shared, and the way into each one's links and embed codes. */
export function ShareIndexView() {
  const { data: projects, isPending, isError, error, refetch } = useProjects();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Share & embed"
        description="Product links, QR codes, and 3D viewers and AR buttons for your own website. Pick a project to get its codes."
      />

      {isError ? (
        <QueryError error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[4.5rem] w-full rounded-xl" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Create a project and add products with 3D models. Each one can then be shared as a link or embedded on your website."
          action={
            <Button nativeButton={false} render={<Link href={ROUTES.projects} />}>
              Go to projects
            </Button>
          }
        />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {projects.map((project) => {
            const live = project.status === "published";
            return (
              <li key={project.id}>
                <Link
                  href={ROUTES.projectShare(project.id)}
                  className="flex items-center gap-4 px-5 py-3.5 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60"
                >
                  <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                    {project.thumbnailUrl ? (
                      <img src={project.thumbnailUrl} alt="" className="size-full object-cover" />
                    ) : (
                      <Share2 className="size-[1.125rem] text-muted-foreground" aria-hidden />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{project.name}</p>
                    <p className="text-[0.8125rem] text-muted-foreground">{pluralize(project.modelCount, "product")}</p>
                  </div>
                  <span className="flex items-center gap-2 text-[0.8125rem]">
                    <span className={cn("size-2 rounded-full", live ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-hidden />
                    {live ? "Links live" : "Not shared"}
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
