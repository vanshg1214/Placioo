"use client";

import { ArrowLeft, Building2, ExternalLink } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { SectionTabs, type TabDefinition } from "@/components/projects/workspace/workspace-tabs";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrand } from "@/hooks/use-brands";
import { useProjects } from "@/hooks/use-projects";
import { PUBLIC_ROUTES, ROUTES } from "@/lib/constants";

const TABS: readonly TabDefinition[] = [
  { label: "Collections", segment: "" },
  { label: "Website", segment: "website" },
  { label: "Share", segment: "share" },
  { label: "Analytics", segment: "analytics" },
  { label: "Settings", segment: "settings" },
];

/** Frame around every brand page: name, address and section tabs. */
export function BrandShell({ brandId, children }: { brandId: string; children: React.ReactNode }) {
  const { data: brand, isPending, isError, error, refetch } = useBrand(brandId);
  const projects = useProjects();

  if (isError) return <QueryError error={error} onRetry={() => refetch()} title="Couldn't load this brand" />;

  if (isPending) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading brand">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (!brand) {
    return (
      <EmptyState
        icon={Building2}
        title="Brand not found"
        description="It may have been deleted, or it belongs to a different account."
        action={
          <Button render={<Link href={ROUTES.brands} />} nativeButton={false}>
            <ArrowLeft /> Back to brands
          </Button>
        }
      />
    );
  }

  const hasLive = (projects.data ?? []).some((project) => project.brandId === brand.id && project.status === "published");

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={ROUTES.brands}
          className="inline-flex items-center gap-1.5 rounded text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-3.5" aria-hidden /> All brands
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{brand.name}</h1>
            <p className="mt-1 font-mono text-[0.8125rem] text-muted-foreground">/p/{brand.slug}</p>
          </div>
          {hasLive && (
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href={PUBLIC_ROUTES.brand(brand.slug)} target="_blank" rel="noreferrer" />}
            >
              <ExternalLink /> Open brand page
            </Button>
          )}
        </div>
      </div>

      <SectionTabs base={ROUTES.brand(brand.id)} tabs={TABS} label="Brand sections" />
      {children}
    </div>
  );
}
