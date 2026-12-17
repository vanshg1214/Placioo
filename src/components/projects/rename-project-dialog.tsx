"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { useUpdateProject } from "@/hooks/use-projects";
import { getErrorMessage } from "@/lib/errors";
import { PROJECT_NAME_MAX, projectNameSchema } from "@/lib/schemas/project";
import type { Project } from "@/types/domain";

const renameSchema = z.object({ name: projectNameSchema });
type RenameInput = z.infer<typeof renameSchema>;

interface RenameProjectDialogProps {
  project: Pick<Project, "id" | "name">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RenameProjectDialog({ project, open, onOpenChange }: RenameProjectDialogProps) {
  const updateProject = useUpdateProject();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RenameInput>({
    resolver: zodResolver(renameSchema),
    defaultValues: { name: project.name },
  });

  async function onSubmit({ name }: RenameInput) {
    setFormError(null);
    if (name === project.name) {
      onOpenChange(false);
      return;
    }
    try {
      await updateProject.mutateAsync({ id: project.id, input: { name } });
      toast.success("Project renamed");
      onOpenChange(false);
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Rename project</DialogTitle>
          <DialogDescription>Choose a new name for “{project.name}”.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {formError && <FormAlert>{formError}</FormAlert>}
          <FormField id="rename-project-name" label="Project name" error={errors.name?.message}>
            <Input
              {...fieldA11y("rename-project-name", errors.name?.message)}
              maxLength={PROJECT_NAME_MAX}
              autoComplete="off"
              autoFocus
              {...register("name")}
            />
          </FormField>
          <div className="flex items-center justify-end gap-2 pt-2">
            <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
            <SubmitButton loading={isSubmitting} loadingText="Saving…">
              Save name
            </SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
