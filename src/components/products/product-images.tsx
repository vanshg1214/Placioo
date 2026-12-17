"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAddProductImage, useProductImages, useRemoveProductImage } from "@/hooks/use-products";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LIMITS } from "@/lib/models/constants";
import { formatBytes } from "@/lib/utils/format";

/* eslint-disable @next/next/no-img-element -- blob:/signed URLs can't go through next/image */

export function ProductImages({ productId, projectId }: { productId: string; projectId: string }) {
  const { data: images = [], isPending } = useProductImages(productId);
  const add = useAddProductImage(productId, projectId);
  const remove = useRemoveProductImage(productId, projectId);
  const input = useRef<HTMLInputElement>(null);

  const atLimit = images.length >= IMAGE_LIMITS.maxPerProduct;

  async function handleFiles(list: FileList | null) {
    for (const file of Array.from(list ?? [])) {
      try {
        await add.mutateAsync(file);
      } catch (error) {
        toast.error(`${file.name}: ${getErrorMessage(error)}`);
      }
    }
    if (input.current) input.current.value = "";
  }

  return (
    <section aria-labelledby="images-heading" className="rounded-2xl border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="images-heading" className="text-sm font-semibold">
            Photos
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Optional gallery shown on the product page. JPG, PNG or WebP, up to {formatBytes(IMAGE_LIMITS.maxFileBytes)}.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={atLimit || add.isPending} onClick={() => input.current?.click()}>
          <ImagePlus /> {add.isPending ? "Adding…" : "Add photos"}
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept={IMAGE_LIMITS.accept}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose product photos"
          onChange={(event) => handleFiles(event.target.files)}
        />
      </div>

      {isPending ? null : images.length === 0 ? (
        <p className="mt-4 rounded-xl bg-muted/60 py-6 text-center text-sm text-muted-foreground">No photos yet.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
          {images.map((image) => (
            <li key={image.id} className="group relative aspect-square overflow-hidden rounded-xl border bg-muted">
              <img src={image.url} alt={image.alt || "Product photo"} loading="lazy" className="size-full object-cover" />
              <Button
                variant="secondary"
                size="icon-sm"
                aria-label="Remove photo"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(image.id, { onError: (error) => toast.error(getErrorMessage(error)) })
                }
                className="absolute top-1.5 right-1.5 opacity-0 shadow-sm transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {images.length} of {IMAGE_LIMITS.maxPerProduct} photos
      </p>
    </section>
  );
}
