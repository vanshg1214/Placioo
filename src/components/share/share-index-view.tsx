"use client";

import { Building2, ChevronRight, Share2 } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { CreateBrandButton } from "@/components/brands/create-brand-button";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrands } from "@/hooks/use-brands";
import { useProjects } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { pluralize } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

/* eslint-disable @next/next/no-img-element -- thumbnails are signed/blob URLs */

/** What each brand shares, collection by collection, and the way into their links and embed codes. */
export function ShareIndexView() {
  const brands = useBrands();
  const projects = useProjects();
  const error = brands.error ?? projects.error;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Share & embed"
        description="Product links, QR codes, and 3D viewers and AR buttons for your clients' websites. Pick a collection to get its codes."
      />

      {error ? (
        <QueryError error={error} onRetry={() => void Promise.all([brands.refetch(), projects.refetch()])} />
      ) : brands.isPending || projects.isPending ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[4.5rem] w-full rounded-xl" />
          ))}
        </div>
      ) : (brands.data ?? []).length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No brands yet"
          description="Create a brand, add a collection and upload products with 3D models. Each one can then be shared or embedded."
          action={<CreateBrandButton label="Create your first brand" />}
        />
      ) : (
        <div className="space-y-8">
          {(brands.data ?? []).map((brand) => {
            const collections = (projects.data ?? []).filter((project) => project.brandId === brand.id);
            return (
              <section key={brand.id} aria-labelledby={`share-brand-${brand.id}`} className="space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 id={`share-brand-${brand.id}`} className="text-base font-semibold">
                    {brand.name} <span className="font-mono text-xs font-normal text-muted-foreground">/p/{brand.slug}</span>
                  </h2>
                  <Link href={ROUTES.brandShare(brand.id)} className="text-sm text-muted-foreground hover:text-foreground">
                    Brand page
                  </Link>
                </div>
                {collections.length === 0 ? (
                  <p className="rounded-xl border border-dashed px-5 py-4 text-sm text-muted-foreground">
                    No collections yet.{" "}
                    <Link href={ROUTES.brand(brand.id)} className="font-medium text-foreground underline-offset-4 hover:underline">
                      Add one
                    </Link>
                  </p>
                ) : (
                  <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {collections.map((project) => {
                      const live = project.status === "published";
                      return (
                        <li key={project.id}>
                          <Link
                            href={ROUTES.projectShare(project.id)}
                            className="flex items-center gap-4 px-5 py-3.5 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60"
                          >
                            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                              {project.thumbnailUrl ? (
                                <img src={project.thumbnailUrl} alt="" className="size-full object-cover" />
                              ) : (
                                <Share2 className="size-[1.125rem] text-muted-foreground" aria-hidden />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium">{project.name}</p>
                              <p className="text-[0.8125rem] text-muted-foreground">{pluralize(project.modelCount, "product")}</p>
                            </div>
                            <span className="flex items-center gap-2 text-[0.8125rem]">
                              <span className={cn("size-2 rounded-full", live ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-hidden />
                              {live ? "Links live" : "Not shared"}
                            </span>
                            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
