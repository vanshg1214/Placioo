"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { CreateBrandButton } from "@/components/brands/create-brand-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useBrands } from "@/hooks/use-brands";
import { useCreateProject } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { ProjectDetailsForm } from "./project-details-form";

interface CreateProjectButtonProps {
  /** The brand to add the collection to. Without it, the dialog asks (and offers a new brand if there is none). */
  brandId?: string;
  size?: React.ComponentProps<typeof Button>["size"];
  variant?: React.ComponentProps<typeof Button>["variant"];
  label?: string;
}

/** "New collection": a collection always belongs to a brand. */
export function CreateProjectButton({
  brandId,
  size = "default",
  variant = "default",
  label = "New collection",
}: CreateProjectButtonProps) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const createProject = useCreateProject();
  const brands = useBrands();
  const [chosen, setChosen] = useState<string | null>(null);

  // Nowhere to put a collection yet: start with the brand.
  if (!brandId && brands.isSuccess && brands.data.length === 0) {
    return <CreateBrandButton size={size} variant={variant} label="New brand" />;
  }

  const target = brandId ?? chosen ?? brands.data?.[0]?.id ?? "";

  return (
    <>
      <Button size={size} variant={variant} onClick={() => setOpen(true)} disabled={!brandId && brands.isPending}>
        <Plus /> {label}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New collection</DialogTitle>
            <DialogDescription>
              A collection holds a group of the brand&apos;s products, with their 3D models and AR settings.
            </DialogDescription>
          </DialogHeader>

          {!brandId && (brands.data?.length ?? 0) > 0 && (
            <div className="space-y-2">
              <Label htmlFor="create-project-brand" className="text-sm font-medium">
                Brand
              </Label>
              <NativeSelect id="create-project-brand" value={target} onChange={(event) => setChosen(event.target.value)}>
                {brands.data!.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          <ProjectDetailsForm
            idPrefix="create-project"
            submitLabel="Create collection"
            pendingLabel="Creating…"
            autoFocus
            secondaryAction={<DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>}
            onSubmit={async (values) => {
              const project = await createProject.mutateAsync({ ...values, brandId: target });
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
