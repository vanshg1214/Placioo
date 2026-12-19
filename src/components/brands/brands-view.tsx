"use client";

import { Building2, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { ProjectGridSkeleton } from "@/components/projects/project-grid";
import { ProjectThumbnail } from "@/components/projects/project-thumbnail";
import { Input } from "@/components/ui/input";
import { useBrands } from "@/hooks/use-brands";
import { useProjects } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { pluralize } from "@/lib/utils/format";
import type { Brand, Project } from "@/types/domain";
import { CreateBrandButton } from "./create-brand-button";

/** Every client brand, with how much is in it and whether anything is shared. */
export function BrandsView() {
  const brands = useBrands();
  const projects = useProjects();
  const [query, setQuery] = useState("");

  const collectionsByBrand = useMemo(() => {
    const map = new Map<string, Project[]>();
    for (const project of projects.data ?? []) map.set(project.brandId, [...(map.get(project.brandId) ?? []), project]);
    return map;
  }, [projects.data]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (brands.data ?? []).filter(
      (brand) => needle === "" || brand.name.toLowerCase().includes(needle) || brand.slug.includes(needle),
    );
  }, [brands.data, query]);

  const error = brands.error ?? projects.error;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Brands"
        description="One brand per client. Each brand has its own collections, products and web address."
        actions={<CreateBrandButton />}
      />

      {error ? (
        <QueryError error={error} onRetry={() => void Promise.all([brands.refetch(), projects.refetch()])} title="Couldn't load your brands" />
      ) : brands.isPending || projects.isPending ? (
        <ProjectGridSkeleton />
      ) : (brands.data ?? []).length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No brands yet"
          description="Create a brand for your first client. You'll add their collections and products inside it."
          action={<CreateBrandButton label="Create your first brand" />}
        />
      ) : (
        <>
          {(brands.data ?? []).length > 6 && (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search brands"
                aria-label="Search brands"
                className="pl-9"
              />
            </div>
          )}
          {filtered.length === 0 ? (
            <EmptyState icon={SearchX} title="No matching brands" description="Try a different search." />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-5">
              {filtered.map((brand) => (
                <BrandCard key={brand.id} brand={brand} collections={collectionsByBrand.get(brand.id) ?? []} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function BrandCard({ brand, collections }: { brand: Brand; collections: Project[] }) {
  const products = collections.reduce((sum, collection) => sum + collection.modelCount, 0);
  const live = collections.filter((collection) => collection.status === "published").length;
  const cover = collections.find((collection) => collection.thumbnailUrl) ?? collections[0];

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-[#e6e6e9] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#d4d4d8] hover:shadow-[0_12px_32px_-16px_rgba(16,24,40,0.25)]">
      <div className="aspect-[16/10] overflow-hidden border-b border-[#f4f4f5] bg-muted">
        <ProjectThumbnail project={cover ?? { id: brand.id, name: brand.name, thumbnailUrl: null }} />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4 pb-3.5">
        <h3 className="text-[0.9375rem] font-semibold tracking-[-0.01em]">
          <Link
            href={ROUTES.brand(brand.id)}
            className="line-clamp-1 outline-none after:absolute after:inset-0 focus-visible:after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            {brand.name}
          </Link>
        </h3>
        <p className="truncate font-mono text-xs text-muted-foreground">/p/{brand.slug}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
          <span>
            {pluralize(collections.length, "collection")} · {pluralize(products, "product")}
          </span>
          {live > 0 && (
            <span className="flex items-center gap-1.5 text-foreground">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden /> {live} live
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
