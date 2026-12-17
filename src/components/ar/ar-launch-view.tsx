"use client";

import { ArrowLeft, PackageX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AuthGuard } from "@/components/layout/auth-guard";
import { EmptyState } from "@/components/layout/empty-state";
import { Logo } from "@/components/layout/logo";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useArConfig, useArModelUrl } from "@/hooks/use-ar";
import { useDevice } from "@/hooks/use-device";
import { useProduct } from "@/hooks/use-products";
import { describeArSupport } from "@/lib/ar/device";
import { DEFAULT_AR_CONFIG } from "@/lib/ar/schema";
import { ROUTES } from "@/lib/constants";
import { ArViewer } from "./ar-viewer";
import { ArSupportBanner } from "./support-banner";

/**
 * Phone-first page opened by the QR code: just the product, its AR button and
 * a clear message if AR can't start. No studio chrome to get in the way.
 */
export function ArLaunchView({ productId }: { productId: string }) {
  return (
    <AuthGuard>
      <ArLaunchContent productId={productId} />
    </AuthGuard>
  );
}

function ArLaunchContent({ productId }: { productId: string }) {
  const product = useProduct(productId);
  const config = useArConfig(productId);
  const model = product.data?.model ?? null;
  const arUrl = useArModelUrl(productId, model?.ar?.bakedAt);

  const device = useDevice();
  const [canActivate, setCanActivate] = useState<boolean | null>(null);

  const error = product.error ?? config.error ?? arUrl.error;
  const studioHref = product.data ? ROUTES.productAr(product.data.projectId, productId) : ROUTES.projects;

  let body: React.ReactNode;
  if (error) {
    body = <QueryError error={error} onRetry={() => { void product.refetch(); void config.refetch(); void arUrl.refetch(); }} title="Couldn't open this product" />;
  } else if (product.isPending || config.isPending) {
    body = <Skeleton className="aspect-square w-full rounded-3xl" aria-busy="true" aria-label="Loading" />;
  } else if (!product.data || !model) {
    body = (
      <EmptyState
        icon={PackageX}
        title="Product not found"
        description="It may have been deleted, or it belongs to a different account."
        action={
          <Button render={<Link href={ROUTES.projects} />} nativeButton={false}>
            <ArrowLeft /> Back to projects
          </Button>
        }
      />
    );
  } else {
    const hasArModel = Boolean(model.ar && arUrl.data);
    const support = device
      ? describeArSupport({ device, arEnabled: product.data.arEnabled, hasArModel, canActivateAr: canActivate })
      : null;

    body = (
      <>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{product.data.name}</h1>
          <p className="mt-1 text-[0.8125rem] text-muted-foreground">Tap “View in your space” to place it in the room with your camera.</p>
        </div>

        <div className="overflow-hidden rounded-3xl border bg-card">
          {arUrl.data ? (
            <ArViewer
              src={arUrl.data}
              alt={`3D model of ${product.data.name}`}
              config={config.data ?? DEFAULT_AR_CONFIG}
              arActive={product.data.arEnabled}
              onCanActivate={setCanActivate}
              className="aspect-square w-full"
            />
          ) : arUrl.isPending && model.ar ? (
            <Skeleton className="aspect-square w-full rounded-none" />
          ) : (
            <div className="flex aspect-square items-center justify-center bg-muted p-8 text-center text-sm text-muted-foreground">
              The AR model hasn&apos;t been generated yet. Open the studio on your computer and press “Generate AR model”.
            </div>
          )}
        </div>

        {support && <ArSupportBanner support={support} />}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-14 items-center justify-between border-b px-4">
        <Logo href={ROUTES.overview} />
        <Button variant="ghost" size="sm" render={<Link href={studioHref} />} nativeButton={false}>
          Studio
        </Button>
      </header>
      <main className="mx-auto max-w-lg space-y-5 px-4 py-6">{body}</main>
    </div>
  );
}
