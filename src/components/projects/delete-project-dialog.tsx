"use client";

import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useDeleteProject } from "@/hooks/use-projects";
import { getErrorMessage } from "@/lib/errors";
import type { Project } from "@/types/domain";

interface DeleteProjectDialogProps {
  project: Pick<Project, "id" | "name" | "modelCount">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Runs after a successful delete (e.g. navigate away from the deleted project). */
  onDeleted?: () => void;
}

export function DeleteProjectDialog({
  project,
  open,
  onOpenChange,
  onDeleted,
}: DeleteProjectDialogProps) {
  const deleteProject = useDeleteProject();
  const [pending, setPending] = useState(false);

  async function confirm() {
    setPending(true);
    try {
      await deleteProject.mutateAsync(project.id);
      toast.success(`“${project.name}” deleted`);
      onOpenChange(false);
      onDeleted?.();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{project.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes the collection
            {project.modelCount > 0 ? `, its ${project.modelCount} models` : ""} its links and its catalogue
            settings. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={confirm} disabled={pending} aria-busy={pending}>
            {pending ? "Deleting…" : "Delete collection"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
