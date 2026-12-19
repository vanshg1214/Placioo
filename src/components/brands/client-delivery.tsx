"use client";

import { Download, ExternalLink, FileArchive, Printer, Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { CopyLink } from "@/components/share/copy-field";
import { Button } from "@/components/ui/button";
import { useArPackDownload } from "@/hooks/use-ar-pack";
import { useBrandKitLink } from "@/hooks/use-brands";
import { useLiveBrandSite } from "@/hooks/use-catalog";
import { usePageOrigin } from "@/hooks/use-origin";
import { PUBLIC_ROUTES, ROUTES } from "@/lib/constants";
import type { Brand } from "@/types/domain";

/**
 * Handing a brand its work: a private delivery page for the brand's team, and
 * the AR files pack (everything in one ZIP). Both cover every live collection.
 */
export function ClientDelivery({ brand, hasLive }: { brand: Brand; hasLive: boolean }) {
  return (
    <section aria-labelledby="client-delivery" className="space-y-3">
      <div>
        <h2 id="client-delivery" className="text-base font-semibold">
          Deliver to the client
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Everything {brand.name}&rsquo;s team needs, without an account.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <DeliveryPageCard brand={brand} hasLive={hasLive} />
        <div className="grid gap-4">
          <FilesPackCard brand={brand} hasLive={hasLive} />
          <PrintCard brand={brand} hasLive={hasLive} />
        </div>
      </div>
    </section>
  );
}

function DeliveryPageCard({ brand, hasLive }: { brand: Brand; hasLive: boolean }) {
  const origin = usePageOrigin();
  const kitLink = useBrandKitLink();
  const [confirm, setConfirm] = useState<"replace" | "remove" | null>(null);
  const url = brand.kitToken ? `${origin}${PUBLIC_ROUTES.kit(brand.kitToken)}` : "";

  async function run(action: "create" | "replace" | "remove") {
    try {
      await kitLink.mutateAsync({ id: brand.id, action });
      setConfirm(null);
      toast.success(action === "remove" ? "Delivery page turned off" : action === "replace" ? "New link made; the old one no longer works" : "Delivery page ready");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <div className="flex flex-col rounded-xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Send className="size-[1.125rem]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="font-semibold">Delivery page</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            A private page with every link, QR code, website code and file, plus how to add them to Shopify, WordPress or Wix. Only
            people with the link can open it.
          </p>
        </div>
      </div>

      <div className="mt-4 flex-1 space-y-3">
        {!brand.kitToken ? (
          <Button onClick={() => void run("create")} disabled={kitLink.isPending || !hasLive}>
            Create delivery page
          </Button>
        ) : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <CopyLink value={url} className="flex-1" />
              <Button variant="outline" nativeButton={false} render={<a href={url} target="_blank" rel="noreferrer" />}>
                <ExternalLink /> Open
              </Button>
            </div>
            {confirm ? (
              <div className="rounded-lg bg-muted px-3 py-2.5 text-sm" role="alert">
                <p>
                  {confirm === "replace"
                    ? "The current link will stop working. Anyone who has it will need the new one."
                    : "The page goes offline and its link stops working. You can turn it on again later with a new link."}
                </p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant={confirm === "remove" ? "destructive" : "default"} onClick={() => void run(confirm)} disabled={kitLink.isPending}>
                    {confirm === "replace" ? "Make a new link" : "Turn off"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setConfirm("replace")}>
                  New link
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm("remove")}>
                  Turn off
                </Button>
              </div>
            )}
          </>
        )}
        {!hasLive && <p className="text-sm text-muted-foreground">Create a collection&rsquo;s links first: the page lists live products.</p>}
      </div>
    </div>
  );
}

function PrintCard({ brand, hasLive }: { brand: Brand; hasLive: boolean }) {
  return (
    <div className="flex flex-col rounded-xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Printer className="size-[1.125rem]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="font-semibold">QR codes to print</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            A4 sheets of cards, small labels or posters for shelves, packaging and showrooms. Print them or save a PDF for a print shop.
          </p>
        </div>
      </div>
      <div className="mt-4">
        {hasLive ? (
          <Button variant="outline" nativeButton={false} render={<Link href={ROUTES.brandQrCodes(brand.id)} />}>
            <Printer /> Open print sheet
          </Button>
        ) : (
          <Button variant="outline" disabled>
            <Printer /> Open print sheet
          </Button>
        )}
      </div>
    </div>
  );
}

function FilesPackCard({ brand, hasLive }: { brand: Brand; hasLive: boolean }) {
  const site = useLiveBrandSite(hasLive ? brand.slug : null);
  const pack = useArPackDownload();
  const products = (site.data?.collections ?? []).reduce((sum, c) => sum + c.products.length, 0);

  return (
    <div className="flex flex-col rounded-xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <FileArchive className="size-[1.125rem]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="font-semibold">AR files pack</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            One ZIP with every live product&rsquo;s 3D model (GLB), iPhone AR file (USDZ), picture, QR codes and website code, plus a
            spreadsheet of all links. For the client&rsquo;s web team, or as a backup.
          </p>
        </div>
      </div>
      <div className="mt-4">
        <Button variant="outline" onClick={() => site.data && void pack.download(site.data)} disabled={!site.data || products === 0 || pack.busy}>
          <Download /> {pack.label ?? (products > 0 ? `Download ZIP (${products} ${products === 1 ? "product" : "products"})` : "Download ZIP")}
        </Button>
      </div>
    </div>
  );
}
