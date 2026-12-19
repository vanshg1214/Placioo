"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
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
import { Input } from "@/components/ui/input";
import { useBrand, useDeleteBrand, useUpdateBrand } from "@/hooks/use-brands";
import { useProjects } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { pluralize } from "@/lib/utils/format";
import { BrandDetailsForm } from "./brand-details-form";
import { CustomDomain } from "./custom-domain";

export function BrandSettings({ brandId }: { brandId: string }) {
  const { data: brand } = useBrand(brandId);
  const projects = useProjects();
  const updateBrand = useUpdateBrand();
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!brand) return null;
  const collections = (projects.data ?? []).filter((project) => project.brandId === brandId);
  const hasLive = collections.some((collection) => collection.status === "published");

  return (
    <div className="max-w-2xl space-y-8">
      <section aria-labelledby="brand-details-heading" className="rounded-2xl border bg-card p-6">
        <h2 id="brand-details-heading" className="text-base font-semibold">
          Brand details
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">The name and description appear on the brand&apos;s public pages.</p>
        <BrandDetailsForm
          key={brand.updatedAt}
          brandId={brand.id}
          idPrefix="brand-settings"
          defaultValues={{ name: brand.name, slug: brand.slug, description: brand.description }}
          submitLabel="Save changes"
          pendingLabel="Saving…"
          requireChanges
          addressHint={
            hasLive
              ? "Changing it changes every link of the brand at once. Links, QR codes and embeds already given out stop working."
              : undefined
          }
          onSubmit={async (values) => {
            await updateBrand.mutateAsync({ id: brand.id, input: values });
            toast.success("Brand updated");
          }}
        />
      </section>

      <CustomDomain brand={brand} />

      <section aria-labelledby="brand-danger-heading" className="rounded-2xl border border-destructive/25 bg-destructive/[0.03] p-6">
        <h2 id="brand-danger-heading" className="text-base font-semibold text-destructive">
          Danger zone
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Deleting the brand permanently removes its {pluralize(collections.length, "collection")}, their products and models, and
          every link of the brand.
        </p>
        <Button variant="destructive" className="mt-4" onClick={() => setDeleteOpen(true)}>
          <Trash2 /> Delete brand
        </Button>
      </section>

      <DeleteBrandDialog brandId={brand.id} name={brand.name} collections={collections.length} open={deleteOpen} onOpenChange={setDeleteOpen} />
    </div>
  );
}

/** Deleting a whole client is rare and can't be undone, so the brand's name must be typed. */
function DeleteBrandDialog({
  brandId,
  name,
  collections,
  open,
  onOpenChange,
}: {
  brandId: string;
  name: string;
  collections: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const deleteBrand = useDeleteBrand();
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const pending = deleteBrand.isPending;

  async function confirm() {
    try {
      await deleteBrand.mutateAsync(brandId);
      toast.success(`“${name}” deleted`);
      onOpenChange(false);
      router.replace(ROUTES.brands);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes {collections > 0 ? `its ${pluralize(collections, "collection")} with all products and models, and ` : ""}
            every link, QR code and embed of the brand. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2">
          <label htmlFor="delete-brand-confirm" className="text-sm">
            Type <span className="font-medium">{name}</span> to confirm
          </label>
          <Input id="delete-brand-confirm" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={confirm} disabled={pending || typed.trim() !== name.trim()} aria-busy={pending}>
            {pending ? "Deleting…" : "Delete brand"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
