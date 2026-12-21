"use client";

import { ArrowLeft, PackageX, Pencil, Smartphone } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useArConfig, useArModelUrl, useCurrentArHash } from "@/hooks/use-ar";
import { useAppearance } from "@/hooks/use-editor-data";
import { useDevice } from "@/hooks/use-device";
import { useModelUrl, useProduct } from "@/hooks/use-products";
import { buildArChecklist } from "@/lib/ar/checklist";
import { describeArSupport } from "@/lib/ar/device";
import { DEFAULT_AR_CONFIG } from "@/lib/ar/schema";
import { ROUTES } from "@/lib/constants";
import { createDefaultConfig } from "@/lib/editor/schema";
import { ArChecklistCard } from "./ar-checklist-card";
import { ArModelCard } from "./ar-model-card";
import { ArSettingsCard } from "./ar-settings-card";
import { ArViewer } from "./ar-viewer";
import { QrCard } from "./qr-card";
import { ArSupportBanner } from "./support-banner";

export function ArProductView({ projectId, productId }: { projectId: string; productId: string }) {
  const product = useProduct(productId);
  const appearance = useAppearance(productId);
  const config = useArConfig(productId);

  const model = product.data?.model ?? null;
  const arUrl = useArModelUrl(productId, model?.ar?.bakedAt);
  const originalUrl = useModelUrl(productId, model?.id);

  // What the user saved in the editor; defaults if they never opened it.
  const saved = useMemo(() => appearance.data?.config ?? createDefaultConfig(), [appearance.data]);
  const currentHash = useCurrentArHash(appearance.isSuccess ? saved : undefined, config.data?.placement);
  const upToDate = model?.ar && currentHash.data ? model.ar.sourceHash === currentHash.data : null;

  const device = useDevice();
  const [canActivate, setCanActivate] = useState<boolean | null>(null);

  const backHref = ROUTES.projectAr(projectId);
  const error = product.error ?? appearance.error ?? config.error;

  if (error) return <QueryError error={error} onRetry={() => { void product.refetch(); void appearance.refetch(); void config.refetch(); }} title="Couldn't load AR settings" />;

  if (product.isPending || appearance.isPending || config.isPending) {
    return (
      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr]" aria-busy="true" aria-label="Loading AR settings">
        <Skeleton className="aspect-[16/11] w-full rounded-2xl" />
        <Skeleton className="h-[32rem] w-full rounded-2xl" />
      </div>
    );
  }

  if (!product.data || product.data.projectId !== projectId || !model) {
    return (
      <EmptyState
        icon={PackageX}
        title="Nothing to set up here"
        description="This product doesn't exist, or it has no 3D model yet."
        action={
          <Button render={<Link href={backHref} />} nativeButton={false}>
            <ArrowLeft /> Back to AR experiences
          </Button>
        }
      />
    );
  }

  const arConfig = config.data ?? DEFAULT_AR_CONFIG;
  const hasArModel = Boolean(model.ar && arUrl.data);
  const viewerSrc = arUrl.data ?? originalUrl.data ?? null;
  const support = device
    ? describeArSupport({ device, arEnabled: product.data.arEnabled, hasArModel, canActivateAr: canActivate })
    : null;
  const origin = device ? { protocol: window.location.protocol, hostname: window.location.hostname } : null;
  const checklist = origin
    ? buildArChecklist({
        stats: model.stats,
        ar: model.ar,
        upToDate: upToDate !== false,
        placement: arConfig.placement,
        originalFileSize: model.fileSize,
        origin,
      })
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 rounded text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-3.5" aria-hidden /> All AR experiences
          </Link>
          <h2 className="mt-2 truncate text-xl font-semibold tracking-tight">{product.data.name}</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" render={<Link href={ROUTES.editor(projectId, productId)} />} nativeButton={false}>
            <Pencil /> Edit in 3D editor
          </Button>
          <Button variant="outline" render={<Link href={ROUTES.arLaunch(productId)} />} nativeButton={false}>
            <Smartphone /> Phone view
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-5 lg:sticky lg:top-24">
          <div className="overflow-hidden rounded-2xl border bg-card">
            {viewerSrc ? (
              <ArViewer
                src={viewerSrc}
                alt={`3D model of ${product.data.name}`}
                config={arConfig}
                arActive={hasArModel && product.data.arEnabled}
                onCanActivate={setCanActivate}
                className="aspect-[4/3] w-full sm:aspect-[16/11]"
              />
            ) : (
              <Skeleton className="aspect-[4/3] w-full rounded-none sm:aspect-[16/11]" />
            )}
          </div>

          {!hasArModel && (
            <p className="rounded-xl bg-muted/70 px-4 py-3 text-[0.8125rem] text-muted-foreground">
              You&apos;re seeing your original model. Generate the AR model to include your edits and turn on the AR button.
            </p>
          )}

          {support && <ArSupportBanner support={support} />}

          {device && hasArModel && product.data.arEnabled && (
            <div className="rounded-2xl border bg-card p-5">
              <QrCard url={`${window.location.origin}${ROUTES.arLaunch(productId)}`} />
            </div>
          )}
        </div>

        <div className="space-y-8">
          <ArModelCard product={product.data} upToDate={upToDate} />
          <ArChecklistCard items={checklist} />
          <ArSettingsCard product={product.data} config={arConfig} />
        </div>
      </div>
    </div>
  );
}
