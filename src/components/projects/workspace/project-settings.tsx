"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useProject, useUpdateProject } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { DeleteProjectDialog } from "../delete-project-dialog";
import { ProjectDetailsForm } from "../project-details-form";

export function ProjectSettings({ projectId }: { projectId: string }) {
  const { data: project } = useProject(projectId);
  const updateProject = useUpdateProject();
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!project) return null;

  return (
    <div className="max-w-2xl space-y-8">
      <section aria-labelledby="details-heading" className="rounded-2xl border bg-card p-6">
        <h2 id="details-heading" className="text-base font-semibold">
          Collection details
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          The name and description are only visible to you.
        </p>
        <ProjectDetailsForm
          // Remount when saved values change so the form re-baselines its "dirty" state.
          key={project.updatedAt}
          idPrefix="settings"
          defaultValues={{ name: project.name, description: project.description }}
          submitLabel="Save changes"
          pendingLabel="Saving…"
          requireChanges
          onSubmit={async (values) => {
            await updateProject.mutateAsync({ id: project.id, input: values });
            toast.success("Collection updated");
          }}
        />
      </section>

      <section
        aria-labelledby="danger-heading"
        className="rounded-2xl border border-destructive/25 bg-destructive/[0.03] p-6"
      >
        <h2 id="danger-heading" className="text-base font-semibold text-destructive">
          Danger zone
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Deleting a collection permanently removes its products, models and links.
        </p>
        <Button variant="destructive" className="mt-4" onClick={() => setDeleteOpen(true)}>
          <Trash2 /> Delete collection
        </Button>
      </section>

      <DeleteProjectDialog
        project={project}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => router.replace(ROUTES.brand(project.brandId))}
      />
    </div>
  );
}
