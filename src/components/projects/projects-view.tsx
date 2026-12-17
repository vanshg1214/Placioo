"use client";

import { FolderPlus, Search, SearchX } from "lucide-react";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { Input } from "@/components/ui/input";
import { useProjects } from "@/hooks/use-projects";
import type { ProjectStatus } from "@/types/domain";
import { CreateProjectButton } from "./create-project-button";
import { ProjectGrid, ProjectGridSkeleton } from "./project-grid";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | ProjectStatus;

const FILTERS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "published", label: "Published" },
];

export function ProjectsView() {
  const { data, isPending, isError, error, refetch } = useProjects();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data ?? []).filter(
      (project) =>
        (status === "all" || project.status === status) &&
        (needle === "" ||
          project.name.toLowerCase().includes(needle) ||
          project.description.toLowerCase().includes(needle)),
    );
  }, [data, query, status]);

  const hasProjects = (data?.length ?? 0) > 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Projects"
        description="Each project has its own products, models, AR settings and catalog."
        actions={<CreateProjectButton />}
      />

      {isError ? (
        <QueryError error={error} onRetry={() => refetch()} title="Couldn't load your projects" />
      ) : isPending ? (
        <ProjectGridSkeleton />
      ) : !hasProjects ? (
        <EmptyState
          icon={FolderPlus}
          title="No projects yet"
          description="Create a project to start uploading models and building a catalog."
          action={<CreateProjectButton label="Create your first project" />}
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search projects"
                aria-label="Search projects"
                className="pl-9"
              />
            </div>

            <div role="group" aria-label="Filter by status" className="flex gap-1 rounded-lg bg-secondary p-1">
              {FILTERS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    status === value
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No matching projects"
              description="Try a different search term or clear the filter."
            />
          ) : (
            <ProjectGrid projects={filtered} />
          )}
        </>
      )}
    </div>
  );
}
