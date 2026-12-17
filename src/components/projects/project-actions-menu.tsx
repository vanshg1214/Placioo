"use client";

import { Copy, ExternalLink, MoreHorizontal, Package, Share2, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDuplicateProject } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import type { Project } from "@/types/domain";
import { DeleteProjectDialog } from "./delete-project-dialog";
import { RenameProjectDialog } from "./rename-project-dialog";

interface ProjectActionsMenuProps {
  project: Project;
  /** Where to go after this project is deleted. Defaults to staying on the page. */
  afterDeleteHref?: string;
}

/** All per-project actions in one place, shared by cards and the workspace header. */
export function ProjectActionsMenu({ project, afterDeleteHref }: ProjectActionsMenuProps) {
  const router = useRouter();
  const duplicateProject = useDuplicateProject();
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function handleDuplicate() {
    try {
      const copy = await duplicateProject.mutateAsync(project.id);
      toast.success(`Created “${copy.name}”`);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Actions for ${project.name}`}
          render={<Button variant="ghost" size="icon-sm" />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onClick={() => router.push(ROUTES.project(project.id))}>
            <ExternalLink /> Open
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => router.push(ROUTES.projectProducts(project.id))}>
            <Package /> Manage products
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => router.push(ROUTES.projectShare(project.id))}>
            <Share2 /> Share &amp; embed
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setRenameOpen(true)}>
            <Pencil /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleDuplicate}>
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {renameOpen && (
        <RenameProjectDialog project={project} open={renameOpen} onOpenChange={setRenameOpen} />
      )}
      <DeleteProjectDialog
        project={project}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={afterDeleteHref ? () => router.replace(afterDeleteHref) : undefined}
      />
    </>
  );
}
