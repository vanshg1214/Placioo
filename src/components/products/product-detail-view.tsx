"use client";

import { ArrowLeft, PackageX, Pencil, ScanLine, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCategories, useProduct, useUpdateProduct } from "@/hooks/use-products";
import { ROUTES } from "@/lib/constants";
import { DeleteProductDialog } from "./delete-product-dialog";
import { ModelPanel } from "./model-panel";
import { ProductForm } from "./product-form";
import { ProductImages } from "./product-images";
import { ProductStatusBadge } from "./product-status-badge";

export function ProductDetailView({ projectId, productId }: { projectId: string; productId: string }) {
  const router = useRouter();
  const { data: product, isPending, isError, error, refetch } = useProduct(productId);
  const { data: categories = [] } = useCategories(projectId);
  const updateProduct = useUpdateProduct(projectId);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const backHref = ROUTES.projectProducts(projectId);

  if (isError) return <QueryError error={error} onRetry={() => refetch()} title="Couldn't load this product" />;

  if (isPending) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]" aria-busy="true" aria-label="Loading product">
        <Skeleton className="aspect-[16/11] w-full rounded-2xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  // The product could belong to another project in the URL: treat that as missing too.
  if (!product || product.projectId !== projectId) {
    return (
      <EmptyState
        icon={PackageX}
        title="Product not found"
        description="It may have been deleted, or it belongs to a different project."
        action={
          <Button render={<Link href={backHref} />} nativeButton={false}>
            <ArrowLeft /> Back to products
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 rounded text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-3.5" aria-hidden /> All products
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h2 className="truncate text-xl font-semibold tracking-tight">{product.name}</h2>
            <ProductStatusBadge status={product.status} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {product.model && (
            <>
              <Button variant="outline" render={<Link href={ROUTES.editor(projectId, product.id)} />} nativeButton={false}>
                <Pencil /> Open 3D editor
              </Button>
              <Button variant="outline" render={<Link href={ROUTES.productAr(projectId, product.id)} />} nativeButton={false}>
                <ScanLine /> Set up AR
              </Button>
            </>
          )}
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> Delete
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-6">
          <ModelPanel product={product} />
          <ProductImages productId={product.id} projectId={projectId} />
        </div>

        <section aria-labelledby="details-heading" className="rounded-2xl border bg-card p-5 lg:sticky lg:top-20">
          <h2 id="details-heading" className="mb-4 text-sm font-semibold">
            Details
          </h2>
          <ProductForm
            // Remount when the saved record changes elsewhere (e.g. category deleted) so the form never shows stale data.
            key={`${product.id}:${product.updatedAt}`}
            product={product}
            categories={categories}
            onSubmit={async (input) => {
              await updateProduct.mutateAsync({ id: product.id, input });
              toast.success("Product saved");
            }}
          />
        </section>
      </div>

      <DeleteProductDialog
        product={product}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => router.replace(backHref)}
      />
    </div>
  );
}
