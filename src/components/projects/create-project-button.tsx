"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCreateProject } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { ProjectDetailsForm } from "./project-details-form";

interface CreateProjectButtonProps {
  size?: React.ComponentProps<typeof Button>["size"];
  variant?: React.ComponentProps<typeof Button>["variant"];
  label?: string;
}

export function CreateProjectButton({
  size = "default",
  variant = "default",
  label = "Create project",
}: CreateProjectButtonProps) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const createProject = useCreateProject();

  return (
    <>
      <Button size={size} variant={variant} onClick={() => setOpen(true)}>
        <Plus /> {label}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create a project</DialogTitle>
            <DialogDescription>
              A project holds your products, 3D models and AR settings.
            </DialogDescription>
          </DialogHeader>

          <ProjectDetailsForm
            idPrefix="create-project"
            submitLabel="Create project"
            pendingLabel="Creating…"
            autoFocus
            secondaryAction={<DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>}
            onSubmit={async (values) => {
              const project = await createProject.mutateAsync(values);
              toast.success(`“${project.name}” created`);
              setOpen(false);
              router.push(ROUTES.project(project.id));
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
