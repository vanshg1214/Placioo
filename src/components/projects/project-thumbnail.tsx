import { Box } from "lucide-react";
/* eslint-disable @next/next/no-img-element -- user-supplied thumbnail URLs are not known to next/image */

import { cn } from "@/lib/utils";
import type { Project } from "@/types/domain";

/** Quiet neutral tones so cards are distinguishable without looking decorative. */
const TINTS = [
  "bg-[#f4f4f5] text-[#52525b]",
  "bg-[#eef1f5] text-[#475467]",
  "bg-[#f3f2ef] text-[#57534e]",
  "bg-[#eff3f8] text-[#3f5170]",
] as const;

function tintFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[hash % TINTS.length];
}

interface ProjectThumbnailProps {
  project: Pick<Project, "id" | "name" | "thumbnailUrl">;
  className?: string;
}

export function ProjectThumbnail({ project, className }: ProjectThumbnailProps) {
  if (project.thumbnailUrl) {
    return (
      <img
        src={project.thumbnailUrl}
        alt={`${project.name} thumbnail`}
        className={cn("size-full bg-[#f4f4f5] object-contain p-4", className)}
        loading="lazy"
      />
    );
  }

  return (
    <div
      aria-hidden
      className={cn("relative flex size-full items-center justify-center", tintFor(project.id), className)}
    >
      <span className="flex size-12 items-center justify-center rounded-xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-black/[0.06]">
        <Box className="size-6" strokeWidth={1.5} />
      </span>
    </div>
  );
}
