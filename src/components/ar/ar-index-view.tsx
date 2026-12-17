"use client";

import { Box, ScanLine } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { ProductGridSkeleton } from "@/components/products/product-card";
import { ProductThumbnail } from "@/components/products/product-thumbnail";
import { Button } from "@/components/ui/button";
import { useProducts } from "@/hooks/use-products";
import { ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { Product } from "@/types/domain";

function arStatus(product: Product): { label: string; className: string } {
  if (!product.arEnabled) return { label: "AR off", className: "bg-secondary text-muted-foreground" };
  if (!product.model?.ar) return { label: "Not generated", className: "bg-warning-soft text-warning" };
  return { label: "AR ready", className: "bg-success-soft text-success" };
}

/** Entry point of the AR Experiences tab: pick a product to set up. */
export function ArIndexView({ projectId }: { projectId: string }) {
  const { data: products, isPending, isError, error, refetch } = useProducts(projectId);
  const withModels = (products ?? []).filter((product) => product.model);

  return (
    <div className="space-y-6">
      <PageHeader size="section"
        title="AR Experiences"
        description="Let customers place your products in their own space with their phone. Choose a product to set it up."
      />

      {isError ? (
        <QueryError error={error} onRetry={() => refetch()} title="Couldn't load products" />
      ) : isPending ? (
        <ProductGridSkeleton />
      ) : withModels.length === 0 ? (
        <EmptyState
          icon={Box}
          title="No models to set up yet"
          description="Upload a 3D model first. It becomes a product you can turn into an AR experience."
          action={
            <Button render={<Link href={ROUTES.projectProducts(projectId)} />} nativeButton={false}>
              Go to products
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {withModels.map((product) => {
            const status = arStatus(product);
            return (
              <article key={product.id} className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card transition-shadow hover:shadow-md">
                <div className="aspect-[4/3] overflow-hidden bg-muted">
                  <ProductThumbnail name={product.name} url={product.thumbnailUrl} className="p-3" />
                </div>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <h3 className="truncate text-[0.95rem] font-semibold">
                      <Link
                        href={ROUTES.productAr(projectId, product.id)}
                        className="outline-none after:absolute after:inset-0 focus-visible:after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
                      >
                        {product.name}
                      </Link>
                    </h3>
                    <span className={cn("mt-1 inline-block rounded-full px-2.5 py-0.5 text-[0.7rem] font-semibold", status.className)}>
                      {status.label}
                    </span>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-ar">
                    <ScanLine className="size-3.5" aria-hidden /> Set up
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
