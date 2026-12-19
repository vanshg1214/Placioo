"use client";

import { AlertTriangle, Check, Copy, ExternalLink, Loader2, Package, RefreshCw, Share2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useBrand } from "@/hooks/use-brands";
import { useLiveSnapshot, usePublish, usePublishedSite, useSaveShareConfig, useShareConfig } from "@/hooks/use-catalog";
import { useProducts } from "@/hooks/use-products";
import { useProject } from "@/hooks/use-projects";
import { createDefaultCatalogConfig, type CatalogConfig } from "@/lib/catalog/schema";
import type { SharedProduct, ShareSnapshot } from "@/lib/catalog/snapshot";
import type { PublishedSite } from "@/lib/data/types";
import { PUBLIC_ROUTES, ROUTES } from "@/lib/constants";
import type { PublishStep } from "@/lib/publish/publish";
import { formatRelativeTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import type { Brand, Product } from "@/types/domain";
import { CatalogueSection } from "./catalogue-section";
import { CollectionWidgetCard } from "./collection-widget-card";
import { useCopied } from "./copy-field";
import { ShareProductDialog } from "./share-product-dialog";

/* eslint-disable @next/next/no-img-element -- thumbnails are signed/blob URLs */

/**
 * A collection's sharing hub: every product's link, QR code and embed codes,
 * under the brand's address. Changes go live when the owner updates the links.
 */
export function ShareView({ projectId }: { projectId: string }) {
  const { backendKind } = useAuth();
  const project = useProject(projectId);
  const brand = useBrand(project.data?.brandId ?? "");
  const products = useProducts(projectId);
  const config = useShareConfig(projectId);
  const site = usePublishedSite(projectId);
  const live =
    site.data?.isPublished && !site.data.takenDownAt && brand.data ? { brand: brand.data.slug, collection: site.data.slug } : null;
  const snapshot = useLiveSnapshot(live);

  const error = products.error ?? config.error ?? site.error ?? brand.error;
  if (error) return <QueryError error={error} onRetry={() => void Promise.all([products.refetch(), config.refetch(), site.refetch()])} />;
  if (products.isPending || config.isPending || site.isPending || project.isPending || brand.isPending || (live && snapshot.isPending)) {
    return <ShareSkeleton />;
  }
  if (!brand.data) return <QueryError error={new Error("This collection's brand no longer exists.")} onRetry={() => void brand.refetch()} />;

  return (
    <ShareContent
      projectId={projectId}
      projectName={project.data?.name ?? ""}
      brand={brand.data}
      products={products.data ?? []}
      config={config.data ?? createDefaultCatalogConfig()}
      site={site.data ?? null}
      liveSnapshot={live ? (snapshot.data ?? null) : null}
      localMode={backendKind === "local"}
    />
  );
}

function ShareContent({
  projectId,
  projectName,
  brand,
  products,
  config,
  site,
  liveSnapshot,
  localMode,
}: {
  projectId: string;
  projectName: string;
  brand: Brand;
  products: Product[];
  config: CatalogConfig;
  site: PublishedSite | null;
  liveSnapshot: ShareSnapshot | null;
  localMode: boolean;
}) {
  const isLive = Boolean(site?.isPublished && !site.takenDownAt);
  const liveById = useMemo(() => new Map((liveSnapshot?.products ?? []).map((p) => [p.id, p])), [liveSnapshot]);
  const [dialog, setDialog] = useState<SharedProduct | null>(null);

  // Something changed since the links were last updated: say so, so the owner knows to update.
  const stale =
    isLive &&
    site !== null &&
    products.some((product) => {
      const shared = isShareable(product) && !config.hiddenProducts.includes(product.id);
      return shared !== liveById.has(product.id) || (shared && product.updatedAt > site.publishedAt);
    });

  return (
    <div className="space-y-6">
      <PageHeader
        size="section"
        title="Share"
        description="Each Active product with a 3D model gets its own link, QR code and embed codes for your website."
      />

      <AddressCard projectId={projectId} brand={brand} site={site} stale={stale} localMode={localMode} />

      <ProductList
        projectId={projectId}
        products={products}
        config={config}
        liveById={liveById}
        brandSlug={isLive ? brand.slug : null}
        onShare={setDialog}
      />

      {liveSnapshot && liveSnapshot.products.length > 0 && <CollectionWidgetCard live={liveSnapshot} />}

      {liveSnapshot ? (
        <CatalogueSection
          key={liveSnapshot.site.publishedAt}
          projectId={projectId}
          projectName={projectName}
          config={config}
          live={liveSnapshot}
          products={products}
        />
      ) : (
        <section className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Catalogue page (optional).</span> Once your links are live you can add one
          page listing all your shared products, drafted by AI from a short description.
        </section>
      )}

      {dialog && site && (
        <ShareProductDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          site={brand.slug}
          product={dialog}
          arLabel={config.arLabel}
          localMode={localMode}
        />
      )}
    </div>
  );
}

const isShareable = (product: Product) => product.status === "active" && product.model !== null;

/* ---------------------------------------------------------------- address and going live */

function AddressCard({
  projectId,
  brand,
  site,
  stale,
  localMode,
}: {
  projectId: string;
  brand: Brand;
  site: PublishedSite | null;
  stale: boolean;
  localMode: boolean;
}) {
  const { publish, unpublish } = usePublish(projectId);
  const [step, setStep] = useState<PublishStep | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const isLive = Boolean(site?.isPublished && !site.takenDownAt);
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  async function goLive() {
    try {
      await publish.mutateAsync({ onStep: setStep });
      toast.success(isLive ? "Links updated" : "Your links are live");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't update the links.");
    } finally {
      setStep(null);
    }
  }

  async function stop() {
    try {
      await unpublish.mutateAsync();
      setConfirmStop(false);
      toast.success("Sharing stopped. The links and embeds no longer work.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't stop sharing.");
    }
  }

  if (site?.takenDownAt) {
    return (
      <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
        <div className="flex gap-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
          <div>
            <h2 className="font-semibold">Sharing was turned off by an administrator</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Links and embeds for this collection don&apos;t work.
              {site.takenDownReason && <> Reason: “{site.takenDownReason}”.</>} Contact support to have them restored.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn("size-2 rounded-full", isLive ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-hidden />
            <h2 className="font-semibold">{isLive ? "Your links are live" : "Not shared yet"}</h2>
            {isLive && site && <span className="text-sm text-muted-foreground">· updated {formatRelativeTime(site.publishedAt)}</span>}
          </div>

          <BrandAddress origin={origin} brand={brand} live={isLive} />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isLive && (
            <Button variant="ghost" onClick={() => setConfirmStop(true)} disabled={publish.isPending}>
              Stop sharing
            </Button>
          )}
          <Button
            size="lg"
            variant={isLive && !stale ? "outline" : "default"}
            onClick={goLive}
            disabled={publish.isPending}
          >
            {publish.isPending ? <Loader2 className="animate-spin" /> : isLive ? <RefreshCw /> : <Share2 />}
            {isLive ? "Update links" : "Create links"}
          </Button>
        </div>
      </div>

      {step && <PublishProgress step={step} />}

      {stale && !step && (
        <p className="mt-4 rounded-lg bg-brand-soft px-3.5 py-2.5 text-[0.8125rem] text-foreground">
          You&apos;ve changed products since the last update. Visitors see the earlier version until you update the links.
        </p>
      )}
      {localMode && !isLive && (
        <p className="mt-4 text-xs text-muted-foreground">
          Local development mode: links work in this browser only, so you can test them before going online.
        </p>
      )}

      <Dialog open={confirmStop} onOpenChange={setConfirmStop}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Stop sharing this collection?</DialogTitle>
            <DialogDescription>
              Every product link, QR code and embed of this collection stops working right away. The brand&apos;s other
              collections are not affected. You can share again later on the same addresses.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmStop(false)}>
              Keep sharing
            </Button>
            <Button variant="destructive" onClick={stop} disabled={unpublish.isPending}>
              {unpublish.isPending && <Loader2 className="animate-spin" />} Stop sharing
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** Links use the brand's address, which is set on the brand (not per collection). */
function BrandAddress({ origin, brand, live }: { origin: string; brand: Brand; live: boolean }) {
  const prefix = `${origin.replace(/^https?:\/\//, "")}${PUBLIC_ROUTES.brand(brand.slug)}/`;
  return (
    <p className="mt-2 text-sm text-muted-foreground">
      {live ? "Product links start with " : "Product links will start with "}
      <span className="font-mono text-[0.8125rem] text-foreground">{prefix}</span>
      {" · "}
      <Link href={ROUTES.brandSettings(brand.id)} className="underline-offset-4 hover:text-foreground hover:underline">
        {brand.name}&apos;s address
      </Link>
    </p>
  );
}

function PublishProgress({ step }: { step: PublishStep }) {
  const total = step.step === "preparing" || step.step === "copying" ? step.total : 1;
  const value =
    step.step === "checking"
      ? 4
      : step.step === "going-live"
        ? 96
        : step.step === "preparing"
          ? 5 + ((step.current - 1) / total) * 45
          : 50 + ((step.current - 1) / total) * 45;
  const text =
    step.step === "checking"
      ? "Checking your products…"
      : step.step === "preparing"
        ? `Preparing the AR file for ${step.productName} (${step.current} of ${step.total})…`
        : step.step === "copying"
          ? `Publishing ${step.productName} (${step.current} of ${step.total})…`
          : "Going live…";
  return (
    <div className="mt-5 space-y-2" role="status" aria-live="polite">
      <Progress value={value} />
      <p className="text-[0.8125rem] text-muted-foreground">{text}</p>
    </div>
  );
}

/* ---------------------------------------------------------------- products */

function ProductList({
  projectId,
  products,
  config,
  liveById,
  brandSlug,
  onShare,
}: {
  projectId: string;
  products: Product[];
  config: CatalogConfig;
  liveById: Map<string, SharedProduct>;
  brandSlug: string | null;
  onShare: (product: SharedProduct) => void;
}) {
  const save = useSaveShareConfig(projectId);

  function toggle(product: Product, shared: boolean) {
    const hidden = new Set(config.hiddenProducts);
    if (shared) hidden.delete(product.id);
    else hidden.add(product.id);
    save.mutate({ ...config, hiddenProducts: [...hidden] }, { onError: () => toast.error("Couldn't save. Try again.") });
  }

  if (products.length === 0) {
    return (
      <EmptyState
        icon={Package}
        title="No products to share yet"
        description="Upload a 3D model to create a product, set it to Active, then come back here for its link and embed codes."
        action={
          <Button nativeButton={false} render={<Link href={ROUTES.projectProducts(projectId)} />}>
            Go to products
          </Button>
        }
      />
    );
  }

  const sorted = [...products].sort((a, b) => Number(isShareable(b)) - Number(isShareable(a)));

  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-4 border-b px-5 py-3.5">
        <h2 className="font-semibold">Products</h2>
        <p className="text-[0.8125rem] text-muted-foreground">Switch off any product you don&apos;t want to share.</p>
      </div>
      <ul className="divide-y">
        {sorted.map((product) => (
          <ProductRow
            key={product.id}
            product={product}
            shared={!config.hiddenProducts.includes(product.id)}
            live={brandSlug ? (liveById.get(product.id) ?? null) : null}
            brandSlug={brandSlug}
            onToggle={(value) => toggle(product, value)}
            onShare={onShare}
          />
        ))}
      </ul>
    </section>
  );
}

function ProductRow({
  product,
  shared,
  live,
  brandSlug,
  onToggle,
  onShare,
}: {
  product: Product;
  shared: boolean;
  live: SharedProduct | null;
  brandSlug: string | null;
  onToggle: (shared: boolean) => void;
  onShare: (product: SharedProduct) => void;
}) {
  const { copied, copy } = useCopied();
  const shareable = isShareable(product);
  const reason = !product.model ? "No 3D model yet" : product.status !== "active" ? `${product.status === "draft" ? "Draft" : "Archived"}: set it to Active to share` : null;

  let state: string;
  if (reason) state = reason;
  else if (!shared) state = "Not shared";
  else if (live) state = live.ar ? "Live with AR" : "Live, 3D only (AR is off)";
  else state = brandSlug ? "Shared after the next update" : "Gets a link when you create links";
  const pageUrl = live && brandSlug ? PUBLIC_ROUTES.product(brandSlug, live.slug) : null;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5 sm:flex-nowrap">
      <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
        {product.thumbnailUrl ? (
          <img src={product.thumbnailUrl} alt="" className="size-full object-contain" />
        ) : (
          <Package className="size-5 text-muted-foreground" aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{product.name}</p>
        <p className={cn("truncate text-[0.8125rem]", live && shared ? "text-emerald-700" : "text-muted-foreground")}>{state}</p>
      </div>

      <div className="flex items-center gap-2">
        {live && pageUrl && shared && (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => copy(`${window.location.origin}${pageUrl}`)}
              className="hidden sm:inline-flex"
            >
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
            </Button>
            <Button variant="ghost" size="icon-sm" nativeButton={false} aria-label={`Open ${product.name}'s page`} render={<a href={pageUrl} target="_blank" rel="noreferrer" />}>
              <ExternalLink />
            </Button>
            <Button variant="outline" size="sm" onClick={() => onShare(live)}>
              <Share2 /> Share &amp; embed
            </Button>
          </>
        )}
        <Switch
          checked={shareable && shared}
          disabled={!shareable}
          onCheckedChange={onToggle}
          aria-label={shared ? `Stop sharing ${product.name}` : `Share ${product.name}`}
          className="ml-2"
        />
      </div>
    </li>
  );
}

function ShareSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading sharing">
      <Skeleton className="h-7 w-32" />
      <Skeleton className="h-36 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
