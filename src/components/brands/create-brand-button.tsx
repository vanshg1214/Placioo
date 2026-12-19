"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCreateBrand } from "@/hooks/use-brands";
import { ROUTES } from "@/lib/constants";
import { BrandDetailsForm } from "./brand-details-form";

export function CreateBrandButton({
  size = "default",
  variant = "default",
  label = "New brand",
}: {
  size?: React.ComponentProps<typeof Button>["size"];
  variant?: React.ComponentProps<typeof Button>["variant"];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const createBrand = useCreateBrand();

  return (
    <>
      <Button size={size} variant={variant} onClick={() => setOpen(true)}>
        <Plus /> {label}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New brand</DialogTitle>
            <DialogDescription>
              One brand per client. Its collections, products and links all live under it.
            </DialogDescription>
          </DialogHeader>

          <BrandDetailsForm
            idPrefix="create-brand"
            submitLabel="Create brand"
            pendingLabel="Creating…"
            autoFocus
            secondaryAction={<DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>}
            onSubmit={async (values) => {
              const brand = await createBrand.mutateAsync(values);
              toast.success(`“${brand.name}” created`);
              setOpen(false);
              router.push(ROUTES.brand(brand.id));
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
