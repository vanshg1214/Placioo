"use client";

import { ArrowRight, Box, CalendarClock, CalendarPlus, Link2, Upload } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { ProductCard } from "@/components/products/product-card";
import { Button } from "@/components/ui/button";
import { useProducts } from "@/hooks/use-products";
import { useProject } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { formatDate, formatRelativeTime } from "@/lib/utils/format";

const RECENT_COUNT = 4;

function Fact({ icon: Icon, label, value }: { icon: typeof Box; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border bg-card p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-semibold">{value}</p>
      </div>
    </div>
  );
}

export function ProjectOverview({ projectId }: { projectId: string }) {
  const { data: project } = useProject(projectId);
  const { data: products } = useProducts(projectId);
  if (!project) return null;

  const recent = (products ?? []).slice(0, RECENT_COUNT);
  const productsHref = ROUTES.projectProducts(project.id);

  return (
    <div className="space-y-6">
      <section aria-label="Project facts" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Fact icon={Box} label="Products" value={String(project.modelCount)} />
        <Fact icon={Link2} label="Project slug" value={project.slug} />
        <Fact icon={CalendarPlus} label="Created" value={formatDate(project.createdAt)} />
        <Fact icon={CalendarClock} label="Last updated" value={formatRelativeTime(project.updatedAt)} />
      </section>

      {project.modelCount === 0 ? (
        <EmptyState
          icon={Box}
          title="No products in this project yet"
          description="Upload a GLB or GLTF model. We'll check it, create a preview and turn it into a product."
          action={
            <Button render={<Link href={productsHref} />} nativeButton={false}>
              <Upload /> Upload your first model
            </Button>
          }
        />
      ) : (
        <section aria-labelledby="recent-products-heading" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="recent-products-heading" className="text-base font-semibold">
              Recent products
            </h2>
            <Button variant="ghost" size="sm" render={<Link href={productsHref} />} nativeButton={false}>
              View all <ArrowRight />
            </Button>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {recent.map((product) => (
              <ProductCard key={product.id} product={product} category={undefined} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
