"use client";

import { Box, ChevronDown, Download, ExternalLink, Printer, QrCode } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { useState } from "react";

import { PublicLoading, PublicNotFound } from "@/components/share/public/public-states";
import { formatPrice } from "@/components/share/public/public-theme";
import { usePublicData } from "@/components/share/public/use-public-snapshot";
import { CopyCode, CopyLink } from "@/components/share/copy-field";
import { Button } from "@/components/ui/button";
import { useArPackDownload } from "@/hooks/use-ar-pack";
import { usePageOrigin } from "@/hooks/use-origin";
import type { BrandKit, ShareSnapshot, SharedProduct } from "@/lib/catalog/snapshot";
import { APP_NAME, PUBLIC_ROUTES } from "@/lib/constants";
import { getBackend } from "@/lib/data";
import {
  arButtonSnippet,
  arLinkSnippet,
  collectionIframeSnippet,
  collectionWidgetSnippet,
  DEFAULT_COLLECTION_WIDGET,
  DEFAULT_MODEL_EMBED,
  modelIframeSnippet,
} from "@/lib/share/snippets";
import { cn } from "@/lib/utils";
import { QrSheet } from "./qr-sheet";
import { qrTargetUrl } from "@/lib/share/qr-target";
import { pluralize } from "@/lib/utils/format";

/* eslint-disable @next/next/no-img-element -- public files and generated QR codes */

const QR_COLORS = { dark: "#0a0a0b", light: "#ffffff" };

export function ClientKitPage({ token, initial }: { token: string; initial: BrandKit | null | undefined }) {
  const kit = usePublicData(["kit", token], initial, () => getBackend().publish.getBrandKit(token));
  if (kit === undefined) return <PublicLoading />;
  if (!kit) return <PublicNotFound local={initial === undefined} title="This page isn’t available" />;
  return <KitView kit={kit} token={token} />;
}

/** The delivery page's products as QR codes on A4 pages. */
export function KitQrSheet({ token, initial }: { token: string; initial: BrandKit | null | undefined }) {
  const kit = usePublicData(["kit", token], initial, () => getBackend().publish.getBrandKit(token));
  if (kit === undefined) return <PublicLoading />;
  if (!kit) return <PublicNotFound local={initial === undefined} title="This page isn’t available" />;
  return <QrSheet site={kit.site} back={{ href: PUBLIC_ROUTES.kit(token), label: "Back to your kit" }} />;
}

/** Public storage files download (rather than open) with `?download=`; local files are same-origin and download anyway. */
function downloadHref(url: string, fileName: string): string {
  if (!url.includes("/storage/v1/object/public/")) return url;
  const next = new URL(url);
  next.searchParams.set("download", fileName);
  return next.toString();
}

async function saveQr(url: string, fileName: string) {
  const dataUrl = await QRCode.toDataURL(url, { margin: 2, width: 1024, color: QR_COLORS });
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = fileName;
  link.click();
}

function KitView({ kit, token }: { kit: BrandKit; token: string }) {
  const origin = usePageOrigin();
  const { site, preparedBy } = kit;
  const collections = site.collections.filter((c) => c.products.length > 0);
  const productCount = collections.reduce((sum, c) => sum + c.products.length, 0);
  const pack = useArPackDownload();
  const websiteUrl = origin ? `${origin}${PUBLIC_ROUTES.brand(site.brand.slug)}` : "";

  return (
    <div className="min-h-dvh bg-[#fafafa] text-[#18181b]">
      <header className="border-b border-[#e4e4e7] bg-white">
        <div className="mx-auto max-w-4xl px-5 pt-12 pb-10 sm:px-8 sm:pt-16">
          {preparedBy && <p className="mb-4 text-sm text-[#71717a]">Prepared by {preparedBy}</p>}
          <h1 className="text-[2rem] leading-[1.1] font-semibold tracking-[-0.025em] sm:text-[2.5rem]">{site.brand.name}: 3D and AR kit</h1>
          <p className="mt-4 max-w-2xl text-[1.0625rem] leading-relaxed text-[#52525b]">
            Everything you need to show your products in 3D and in your customers&rsquo; rooms. Send the links, print the QR codes, or
            add the code to your own website. Nothing here needs an account.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={() => void pack.download(site)} disabled={pack.busy || productCount === 0}>
              <Download /> {pack.label ?? "Download all files (ZIP)"}
            </Button>
            <Button size="lg" variant="outline" nativeButton={false} render={<a href={PUBLIC_ROUTES.brand(site.brand.slug)} target="_blank" rel="noreferrer" />}>
              <ExternalLink /> Open your website
            </Button>
            <Button size="lg" variant="outline" nativeButton={false} render={<Link href={`${PUBLIC_ROUTES.kit(token)}/qr-codes`} />}>
              <Printer /> Print QR codes
            </Button>
          </div>
          <p className="mt-4 text-sm text-[#71717a]">
            {pluralize(productCount, "product")} in {pluralize(collections.length, "collection")}. The ZIP has every 3D model, iPhone AR
            file, picture and QR code, plus a spreadsheet of all links.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-12 px-5 py-12 sm:px-8">
        <section aria-labelledby="kit-website">
          <h2 id="kit-website" className="text-xl font-semibold tracking-[-0.015em]">
            Your website
          </h2>
          <p className="mt-1.5 text-[0.9375rem] text-[#52525b]">One page with all your products. Share it anywhere, or link to it from your own site.</p>
          <div className="mt-4 flex flex-col gap-4 rounded-xl border border-[#e4e4e7] bg-white p-4 sm:flex-row sm:items-center">
            <CopyLink value={websiteUrl} className="flex-1" />
            <Button variant="outline" onClick={() => void saveQr(websiteUrl, `${site.brand.slug}-website-qr.png`)} disabled={!websiteUrl}>
              <QrCode /> QR code
            </Button>
          </div>
          {kit.domain && (
            <p className="mt-3 text-sm text-[#52525b]">
              Also on your own domain:{" "}
              <a href={`https://${kit.domain}`} target="_blank" rel="noreferrer" className="font-medium text-[#18181b] underline underline-offset-2">
                {kit.domain}
              </a>
            </p>
          )}
        </section>

        {collections.map((collection) => (
          <CollectionSection key={collection.site.slug} collection={collection} origin={origin} />
        ))}

        <Guides />
      </main>

      <footer className="pb-8 text-center text-xs text-[#a1a1aa]">3D and AR by {APP_NAME}</footer>
    </div>
  );
}

function CollectionSection({ collection, origin }: { collection: ShareSnapshot; origin: string }) {
  const brand = collection.site.brand.slug;
  return (
    <section aria-labelledby={`kit-${collection.site.slug}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={`kit-${collection.site.slug}`} className="text-xl font-semibold tracking-[-0.015em]">
          {collection.site.name}
        </h2>
        {collection.catalogue && (
          <a
            href={PUBLIC_ROUTES.collection(brand, collection.site.slug)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm text-[#52525b] hover:text-[#18181b]"
          >
            Catalogue page <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
      <ul className="mt-4 divide-y divide-[#e4e4e7] overflow-hidden rounded-xl border border-[#e4e4e7] bg-white">
        {collection.products.map((product) => (
          <ProductRow key={product.id} product={product} collection={collection} origin={origin} />
        ))}
      </ul>
      {origin && (
        <details className="group mt-3 rounded-xl border border-[#e4e4e7] bg-white">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-[#18181b]/20 [&::-webkit-details-marker]:hidden">
            <span>Whole collection on your website (one paste)</span>
            <ChevronDown className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
          </summary>
          <div className="space-y-4 border-t border-[#f4f4f5] p-4">
            <p className="text-sm text-[#52525b]">Shows every product above in a grid; visitors tap one to see it in 3D and in their room.</p>
            <CopyCode label="Collection widget" code={collectionWidgetSnippet(origin, brand, collection.site.slug, DEFAULT_COLLECTION_WIDGET)} />
            <CopyCode
              label="For website builders that don't allow scripts"
              code={collectionIframeSnippet(origin, brand, collection.site.slug, collection.site.name, DEFAULT_COLLECTION_WIDGET)}
            />
          </div>
        </details>
      )}
    </section>
  );
}

function ProductRow({ product, collection, origin }: { product: SharedProduct; collection: ShareSnapshot; origin: string }) {
  const [open, setOpen] = useState(false);
  const brand = collection.site.brand.slug;
  const pageUrl = origin ? `${origin}${PUBLIC_ROUTES.product(brand, product.slug)}` : "";
  const price = formatPrice(product.price, product.currency);
  const button = { label: collection.site.arLabel, color: "#18181b", textColor: "#ffffff", shape: "pill" as const };
  const files = [
    { label: "3D model (GLB)", url: product.model.url, name: `${product.slug}.glb` },
    product.usdzUrl && { label: "iPhone AR file (USDZ)", url: product.usdzUrl, name: `${product.slug}.usdz` },
    product.posterUrl && { label: "Picture", url: product.posterUrl, name: `${product.slug}-picture` },
  ].filter((file): file is { label: string; url: string; name: string } => Boolean(file));

  return (
    <li className="p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#f4f4f5]">
            {product.posterUrl ? <img src={product.posterUrl} alt="" className="size-full object-contain" /> : <Box className="size-6 text-[#a1a1aa]" aria-hidden />}
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium">{product.name}</p>
            <p className="mt-0.5 text-sm text-[#71717a]">
              {[price, product.usdzUrl ? "AR on iPhone and Android" : product.ar ? "AR on Android" : "3D only"].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={pageUrl || undefined} target="_blank" rel="noreferrer" />}>
            <ExternalLink /> Open
          </Button>
          <Button variant="outline" size="sm" onClick={() => void saveQr(qrTargetUrl(pageUrl), `${product.slug}-qr.png`)} disabled={!pageUrl}>
            <QrCode /> QR code
          </Button>
          <Button variant="outline" size="sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            Code and files <ChevronDown className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")} />
          </Button>
        </div>
      </div>

      {open && origin && (
        <div className="mt-5 space-y-5 border-t border-[#f4f4f5] pt-5">
          <div className="space-y-2">
            <p className="text-sm font-medium">Link</p>
            <CopyLink value={pageUrl} />
          </div>
          <CopyCode label="3D viewer: paste where the product should appear" code={modelIframeSnippet(origin, brand, product.slug, product.name, DEFAULT_MODEL_EMBED)} />
          <CopyCode label="AR button: opens the product in the visitor's room" code={arButtonSnippet(origin, brand, product.slug, button)} />
          <CopyCode label="AR button for sites that don't allow scripts" code={arLinkSnippet(origin, brand, product.slug, button)} />
          <div className="space-y-2">
            <p className="text-sm font-medium">Files</p>
            <div className="flex flex-wrap gap-2">
              {files.map((file) => (
                <Button key={file.label} variant="outline" size="sm" nativeButton={false} render={<a href={downloadHref(file.url, file.name)} download={file.name} />}>
                  <Download /> {file.label}
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

const GUIDES: ReadonlyArray<{ id: string; label: string; steps: string[] }> = [
  {
    id: "shopify",
    label: "Shopify",
    steps: [
      "In Shopify, open Online Store, then Themes, then Customize.",
      "Open the product page, choose Add block, then Custom Liquid.",
      "Paste the 3D viewer or AR button code of the product, then Save.",
      "For a different product on each page, paste the code into that product's description instead, using the Show HTML button.",
    ],
  },
  {
    id: "wordpress",
    label: "WordPress",
    steps: [
      "Edit the page or product where the 3D view should appear.",
      "Add a Custom HTML block (WooCommerce: switch the description to the Text tab).",
      "Paste the 3D viewer or AR button code of the product, then Update.",
    ],
  },
  {
    id: "builders",
    label: "Wix and Squarespace",
    steps: [
      "Wix: choose Add, then Embed code, then Embed HTML. Squarespace: add a Code block.",
      "Paste the 3D viewer code. If the AR button doesn't show, use the version for sites that don't allow scripts.",
      "Publish the page.",
    ],
  },
  {
    id: "any",
    label: "Any website",
    steps: [
      "Paste the 3D viewer code where the product should appear. It works like a video embed.",
      "Or paste the AR button code next to the product. If you use several AR buttons on one page, the <script> line is only needed once.",
      "Print QR codes at least 2 cm wide, on a light background, so phones read them easily.",
    ],
  },
];

function Guides() {
  const [tab, setTab] = useState(GUIDES[0].id);
  const guide = GUIDES.find((g) => g.id === tab) ?? GUIDES[0];
  return (
    <section aria-labelledby="kit-guides">
      <h2 id="kit-guides" className="text-xl font-semibold tracking-[-0.015em]">
        Adding 3D and AR to your website
      </h2>
      <p className="mt-1.5 text-[0.9375rem] text-[#52525b]">Open &ldquo;Code and files&rdquo; on a product above to copy its code.</p>
      <div className="mt-4 rounded-xl border border-[#e4e4e7] bg-white">
        <div role="tablist" aria-label="Website platform" className="flex gap-1 overflow-x-auto border-b border-[#e4e4e7] p-1.5">
          {GUIDES.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={tab === g.id}
              onClick={() => setTab(g.id)}
              className={cn(
                "h-8 shrink-0 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-[#18181b]/20",
                tab === g.id ? "bg-[#f4f4f5] text-[#18181b]" : "text-[#71717a] hover:text-[#18181b]",
              )}
            >
              {g.label}
            </button>
          ))}
        </div>
        <ol role="tabpanel" className="space-y-3 p-5">
          {guide.steps.map((step, index) => (
            <li key={step} className="flex gap-3 text-[0.9375rem] leading-relaxed">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#f4f4f5] text-xs font-semibold">{index + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
