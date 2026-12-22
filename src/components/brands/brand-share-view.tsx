"use client";

import { ChevronRight, ExternalLink, Share2 } from "lucide-react";
import Link from "next/link";

import { QueryError } from "@/components/layout/query-error";
import { CopyLink } from "@/components/share/copy-field";
import { ClientDelivery } from "./client-delivery";
import { StoreSetup } from "@/components/share/store-setup";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrand } from "@/hooks/use-brands";
import { usePageOrigin } from "@/hooks/use-origin";
import { useProjects } from "@/hooks/use-projects";
import { PUBLIC_ROUTES, ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { pluralize } from "@/lib/utils/format";

/* eslint-disable @next/next/no-img-element -- thumbnails are signed/blob URLs */

/**
 * Everything the brand shares: its page (all live collections) and each
 * collection's links. Links are created per collection, so updating one
 * collection never touches the others.
 */
export function BrandShareView({ brandId }: { brandId: string }) {
  const origin = usePageOrigin();
  const brand = useBrand(brandId);
  const projects = useProjects();

  const error = brand.error ?? projects.error;
  if (error) return <QueryError error={error} onRetry={() => void Promise.all([brand.refetch(), projects.refetch()])} />;
  if (brand.isPending || projects.isPending || !brand.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  const collections = (projects.data ?? []).filter((project) => project.brandId === brandId);
  const live = collections.filter((collection) => collection.status === "published");
  const pageUrl = `${origin}${PUBLIC_ROUTES.brand(brand.data.slug)}`;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <span className={cn("size-2 rounded-full", live.length > 0 ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-hidden />
          <h2 className="font-semibold">Brand page</h2>
        </div>
        {live.length > 0 ? (
          <>
            <p className="mt-1 text-sm text-muted-foreground">
              One page with all {pluralize(live.length, "live collection")} of {brand.data.name}. Send it to the client, or link to it
              from their website.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
              <CopyLink value={pageUrl} className="flex-1" />
              <Button variant="outline" nativeButton={false} render={<a href={pageUrl} target="_blank" rel="noreferrer" />}>
                <ExternalLink /> Open
              </Button>
            </div>
            {brand.data.customDomain && (
              <p className="mt-3 text-sm text-muted-foreground">
                Also on {brand.data.name}&rsquo;s own domain:{" "}
                <a href={`https://${brand.data.customDomain}`} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">
                  {brand.data.customDomain}
                </a>{" "}
                (set up in Settings)
              </p>
            )}
          </>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            The brand page at <span className="font-mono text-[0.8125rem] text-foreground">{pageUrl.replace(/^https?:\/\//, "")}</span>{" "}
            appears once a collection has links. Open a collection below and create its links.
          </p>
        )}
      </section>

      <ClientDelivery brand={brand.data} hasLive={live.length > 0} />

      <section aria-labelledby="brand-share-store" className="rounded-xl border bg-card p-5 sm:p-6">
        <h2 id="brand-share-store" className="font-semibold">
          Online store setup
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          For a store with many products: the code goes into the store&apos;s product page layout once, and each product only needs its
          address, {brand.data.slug}/product-address. The delivery page shows the same steps to the client.
        </p>
        <div className="mt-5">{origin && <StoreSetup origin={origin} brand={brand.data.slug} arLabel="View in your room" />}</div>
      </section>

      <section aria-labelledby="brand-share-collections" className="space-y-3">
        <div>
          <h2 id="brand-share-collections" className="text-base font-semibold">
            Links by collection
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Each product gets a link, QR code and embed codes, all starting with{" "}
            <span className="font-mono text-[0.8125rem] text-foreground">/p/{brand.data.slug}/</span>.
          </p>
        </div>

        {collections.length === 0 ? (
          <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
            No collections yet.{" "}
            <Link href={ROUTES.brand(brandId)} className="font-medium text-foreground underline-offset-4 hover:underline">
              Add the first one
            </Link>
            .
          </p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {collections.map((collection) => {
              const isLive = collection.status === "published";
              return (
                <li key={collection.id}>
                  <Link
                    href={ROUTES.projectShare(collection.id)}
                    className="flex items-center gap-4 px-5 py-3.5 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60"
                  >
                    <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                      {collection.thumbnailUrl ? (
                        <img src={collection.thumbnailUrl} alt="" className="size-full object-cover" />
                      ) : (
                        <Share2 className="size-[1.125rem] text-muted-foreground" aria-hidden />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{collection.name}</p>
                      <p className="text-[0.8125rem] text-muted-foreground">{pluralize(collection.modelCount, "product")}</p>
                    </div>
                    <span className="flex items-center gap-2 text-[0.8125rem]">
                      <span className={cn("size-2 rounded-full", isLive ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-hidden />
                      {isLive ? "Links live" : "Not shared"}
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
