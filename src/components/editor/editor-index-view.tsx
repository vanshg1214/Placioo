"use client";

import { Box, Pencil } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { ProductGridSkeleton } from "@/components/products/product-card";
import { ProductThumbnail } from "@/components/products/product-thumbnail";
import { Button } from "@/components/ui/button";
import { useProducts } from "@/hooks/use-products";
import { ROUTES } from "@/lib/constants";
import { formatCompact } from "@/lib/utils/format";

/** Entry point of the 3D Editor tab: pick which product to edit. */
export function EditorIndexView({ projectId }: { projectId: string }) {
  const { data: products, isPending, isError, error, refetch } = useProducts(projectId);
  const editable = (products ?? []).filter((product) => product.model);

  return (
    <div className="space-y-6">
      <PageHeader size="section"
        title="3D Editor"
        description="Choose a product to tune its lighting, materials, size and camera. Changes save automatically."
      />

      {isError ? (
        <QueryError error={error} onRetry={() => refetch()} title="Couldn't load products" />
      ) : isPending ? (
        <ProductGridSkeleton />
      ) : editable.length === 0 ? (
        <EmptyState
          icon={Box}
          title="No models to edit yet"
          description="Upload a 3D model first. It becomes a product you can open here."
          action={
            <Button render={<Link href={ROUTES.projectProducts(projectId)} />} nativeButton={false}>
              Go to products
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {editable.map((product) => (
            <article key={product.id} className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card transition-shadow hover:shadow-md">
              <div className="aspect-[4/3] overflow-hidden bg-muted">
                <ProductThumbnail name={product.name} url={product.thumbnailUrl} className="p-3" />
              </div>
              <div className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <h3 className="truncate text-[0.95rem] font-semibold">
                    <Link
                      href={ROUTES.editor(projectId, product.id)}
                      className="outline-none after:absolute after:inset-0 focus-visible:after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
                    >
                      {product.name}
                    </Link>
                  </h3>
                  {product.model && (
                    <p className="text-xs text-muted-foreground">{formatCompact(product.model.stats.triangles)} tris</p>
                  )}
                </div>
                <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-primary">
                  <Pencil className="size-3.5" aria-hidden /> Edit
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
