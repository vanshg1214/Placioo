import Link from "next/link";

import { ROUTES } from "@/lib/constants";
import { formatRelativeTime, pluralize } from "@/lib/utils/format";
import type { Project } from "@/types/domain";
import { ProjectActionsMenu } from "./project-actions-menu";
import { ProjectStatusBadge } from "./project-status-badge";
import { ProjectThumbnail } from "./project-thumbnail";

export function ProjectCard({ project }: { project: Project }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-[#e6e6e9] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#d6d9f5] hover:shadow-[0_12px_32px_-12px_rgba(67,56,202,0.25)]">
      <div className="aspect-[16/10] overflow-hidden border-b border-[#f4f4f5] bg-muted">
        <ProjectThumbnail project={project} />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 pb-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-[0.9375rem] font-semibold tracking-[-0.01em]">
            {/* Stretched link: the whole card is clickable; the menu sits above it. */}
            <Link
              href={ROUTES.project(project.id)}
              className="line-clamp-1 outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:rounded-2xl"
            >
              {project.name}
            </Link>
          </h3>
          <div className="relative z-10 -mt-1 -mr-1.5">
            <ProjectActionsMenu project={project} />
          </div>
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {pluralize(project.modelCount, "model")} · Updated {formatRelativeTime(project.updatedAt)}
          </span>
          <ProjectStatusBadge status={project.status} />
        </div>
      </div>
    </article>
  );
}
