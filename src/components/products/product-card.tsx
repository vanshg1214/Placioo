"use client";

import { Box, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/lib/constants";
import { formatCompact, formatPrice } from "@/lib/utils/format";
import type { Category, Product } from "@/types/domain";
import { DeleteProductDialog } from "./delete-product-dialog";
import { ProductStatusBadge } from "./product-status-badge";
import { ProductThumbnail } from "./product-thumbnail";

interface ProductCardProps {
  product: Product;
  category: Category | undefined;
}

export function ProductCard({ product, category }: ProductCardProps) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const href = ROUTES.product(product.projectId, product.id);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card transition-shadow hover:shadow-md">
      <div className="aspect-[4/3] overflow-hidden bg-muted">
        <ProductThumbnail name={product.name} url={product.thumbnailUrl} className="p-3" />
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-[0.95rem] font-semibold">
            <Link
              href={href}
              className="line-clamp-1 outline-none after:absolute after:inset-0 focus-visible:after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
            >
              {product.name}
            </Link>
          </h3>
          <div className="relative z-10 -mt-1 -mr-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger aria-label={`Actions for ${product.name}`} render={<Button variant="ghost" size="icon-sm" />}>
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => router.push(href)}>
                  <Pencil /> Edit details
                </DropdownMenuItem>
                {product.model && (
                  <DropdownMenuItem onClick={() => router.push(ROUTES.editor(product.projectId, product.id))}>
                    <Box /> Open 3D editor
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          {product.price === null ? "No price" : formatPrice(product.price, product.currency)}
          {category && <span> · {category.name}</span>}
        </p>

        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          <ProductStatusBadge status={product.status} />
          {product.arEnabled && (
            <Badge variant="secondary" className="bg-ar-soft font-medium text-ar">
              AR
            </Badge>
          )}
          {product.model && (
            <span className="ml-auto text-xs text-muted-foreground">{formatCompact(product.model.stats.triangles)} tris</span>
          )}
        </div>
      </div>

      <DeleteProductDialog product={product} open={deleteOpen} onOpenChange={setDeleteOpen} />
    </article>
  );
}

export function ProductGridSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true" aria-label="Loading products">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-2xl border bg-card">
          <div className="aspect-[4/3] animate-pulse bg-muted" />
          <div className="space-y-3 p-4">
            <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
