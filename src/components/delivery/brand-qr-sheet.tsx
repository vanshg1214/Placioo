"use client";

import { QueryError } from "@/components/layout/query-error";
import { PageSkeleton } from "@/components/layout/page-skeleton";
import { useBrand } from "@/hooks/use-brands";
import { useLiveBrandSite } from "@/hooks/use-catalog";
import { ROUTES } from "@/lib/constants";
import { QrSheet } from "./qr-sheet";

/** The print sheet for the team: every live product of one brand. */
export function BrandQrSheet({ brandId }: { brandId: string }) {
  const brand = useBrand(brandId);
  const site = useLiveBrandSite(brand.data?.slug ?? null);
  const back = { href: ROUTES.brandShare(brandId), label: "Back to sharing" };

  const error = brand.error ?? site.error;
  if (error) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        <QueryError error={error} onRetry={() => void Promise.all([brand.refetch(), site.refetch()])} />
      </div>
    );
  }
  if (!brand.data || site.isPending) return <PageSkeleton />;
  if (!site.data || site.data.collections.length === 0) {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="text-lg font-semibold">Nothing to print yet</h1>
        <p className="mt-2 text-sm text-muted-foreground">QR codes open live product pages. Make a collection&apos;s links live first.</p>
      </div>
    );
  }
  return <QrSheet site={site.data} back={back} />;
}
