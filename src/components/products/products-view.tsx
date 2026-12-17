"use client";

import { Package, Search, SearchX, Tags, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useModelUploads } from "@/hooks/use-model-uploads";
import { useCategories, useProducts } from "@/hooks/use-products";
import { MODEL_ACCEPT } from "@/lib/models/constants";
import { cn } from "@/lib/utils";
import type { ProductStatus } from "@/types/domain";
import { CategoryManagerDialog } from "./category-manager-dialog";
import { ProductCard, ProductGridSkeleton } from "./product-card";
import { UploadDropzone } from "./upload-dropzone";
import { UploadQueue } from "./upload-queue";

type StatusFilter = "all" | ProductStatus;

const STATUS_FILTERS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

const ALL = "all";
const NONE = "none";

export function ProductsView({ projectId }: { projectId: string }) {
  const { data: products, isPending, isError, error, refetch } = useProducts(projectId);
  const { data: categories = [] } = useCategories(projectId);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  // New uploads join the category currently being viewed.
  const uploadCategory = categoryFilter === ALL || categoryFilter === NONE ? null : categoryFilter;
  const uploads = useModelUploads(projectId, uploadCategory);

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (products ?? []).filter((product) => {
      if (status !== "all" && product.status !== status) return false;
      if (categoryFilter === NONE && product.categoryId !== null) return false;
      if (categoryFilter !== ALL && categoryFilter !== NONE && product.categoryId !== categoryFilter) return false;
      return needle === "" || product.name.toLowerCase().includes(needle) || product.description.toLowerCase().includes(needle);
    });
  }, [products, query, status, categoryFilter]);

  const hasProducts = (products?.length ?? 0) > 0;
  const hasActivity = uploads.items.length > 0;

  function hasFiles(event: React.DragEvent) {
    return Array.from(event.dataTransfer.types).includes("Files");
  }

  return (
    <div
      className="relative space-y-6"
      onDragEnter={(event) => {
        if (!hasFiles(event)) return;
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => hasFiles(event) && event.preventDefault()}
      onDragLeave={(event) => {
        if (!hasFiles(event)) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        uploads.addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <PageHeader size="section"
        title="Products"
        description="Every model you upload becomes a product with its own 3D view, details and AR."
        actions={
          <>
            <Button variant="outline" onClick={() => setCategoriesOpen(true)}>
              <Tags /> Categories
            </Button>
            <Button onClick={() => fileInput.current?.click()}>
              <Upload /> Upload models
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={MODEL_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-label="Choose 3D model files"
              onChange={(event) => {
                uploads.addFiles(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
          </>
        }
      />

      <UploadQueue
        projectId={projectId}
        items={uploads.items}
        onRetry={uploads.retry}
        onDismiss={uploads.dismiss}
        onClearFinished={uploads.clearFinished}
      />

      {isError ? (
        <QueryError error={error} onRetry={() => refetch()} title="Couldn't load products" />
      ) : isPending ? (
        <ProductGridSkeleton />
      ) : !hasProducts ? (
        hasActivity ? null : (
          <div className="space-y-4">
            <UploadDropzone onFiles={uploads.addFiles} />
            <EmptyState
              icon={Package}
              title="No products yet"
              description="Upload a GLB or GLTF file above. We'll check it, make a preview and create the product for you."
              className="py-10"
            />
          </div>
        )
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search products"
                aria-label="Search products"
                className="pl-9"
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <NativeSelect
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className="sm:w-48"
              >
                <option value={ALL}>All categories</option>
                <option value={NONE}>Uncategorised</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </NativeSelect>

              <div role="group" aria-label="Filter by status" className="flex gap-1 rounded-lg bg-secondary p-1">
                {STATUS_FILTERS.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={status === value}
                    onClick={() => setStatus(value)}
                    className={cn(
                      "rounded-md px-3 py-1 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                      status === value ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState icon={SearchX} title="No matching products" description="Try a different search term or clear the filters." />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  category={product.categoryId ? categoryById.get(product.categoryId) : undefined}
                />
              ))}
            </div>
          )}
        </>
      )}

      {dragging && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
        >
          <div className="rounded-2xl border-2 border-dashed border-primary bg-accent px-10 py-8 text-center">
            <Upload className="mx-auto size-8 text-primary" />
            <p className="mt-3 text-base font-semibold">Drop to add 3D models</p>
          </div>
        </div>
      )}

      {categoriesOpen && (
        <CategoryManagerDialog projectId={projectId} open={categoriesOpen} onOpenChange={setCategoriesOpen} />
      )}
    </div>
  );
}
