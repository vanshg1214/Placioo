"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { formatPrice } from "@/components/share/public/public-theme";
import type { BrandSite } from "@/lib/catalog/snapshot";
import { productPageUrl } from "@/lib/delivery/pack";
import { qrTargetUrl } from "@/lib/share/qr-target";
import { paginate, SHEET_LAYOUTS, sheetItems, type SheetItem, type SheetLayout } from "@/lib/delivery/qr-sheet";
import { usePageOrigin } from "@/hooks/use-origin";
import { cn } from "@/lib/utils";

/* eslint-disable @next/next/no-img-element -- generated SVG codes and public pictures, printed */

const INK = "#18181b";
const SCAN_LINE = "Scan with your phone camera to see it in your room";

/**
 * A brand's products as QR codes on A4 pages: cards, small labels or one
 * poster per page. Each code opens the product's page, where AR starts.
 */
export function QrSheet({ site, back }: { site: BrandSite; back: { href: string; label: string } }) {
  const origin = usePageOrigin();
  const [layout, setLayout] = useState<SheetLayout>("cards");
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const [prices, setPrices] = useState(true);
  const brand = site.brand.slug;

  const items = useMemo(() => sheetItems(site, chosen), [site, chosen]);
  const codes = useQuery({
    queryKey: ["qr-sheet", origin, brand, site.collections.map((c) => `${c.site.slug}@${c.site.publishedAt}`).join(",")],
    enabled: origin !== "",
    staleTime: Infinity,
    queryFn: async () => {
      const entries = await Promise.all(
        sheetItems(site, null).map(async ({ product }) => {
          const svg = await QRCode.toString(qrTargetUrl(productPageUrl(origin, brand, product)), {
            type: "svg",
            margin: 0,
            errorCorrectionLevel: "M",
            color: { dark: INK, light: "#ffffff" },
          });
          return [product.id, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`] as const;
        }),
      );
      return new Map(entries);
    },
  });

  const spec = SHEET_LAYOUTS[layout];
  const pages = paginate(items, spec.perPage);
  const toggle = (slug: string) =>
    setChosen((current) => {
      const next = new Set(current ?? site.collections.map((c) => c.site.slug));
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next.size === site.collections.length ? null : next;
    });

  return (
    <div className="min-h-dvh bg-[#f4f4f5] text-[#18181b] print:min-h-0 print:bg-white">
      <style>{"@page { size: A4; margin: 0; } @media print { html, body { background: #fff !important; } }"}</style>

      <div className="border-b border-[#e4e4e7] bg-white print:hidden">
        <div className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
          <Link href={back.href} className="inline-flex items-center gap-1.5 text-sm text-[#52525b] hover:text-[#18181b]">
            <ArrowLeft className="size-4" aria-hidden /> {back.label}
          </Link>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-[-0.02em]">{site.brand.name}: QR codes to print</h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#52525b]">
                Put them on shelves, price tags, packaging or in a showroom. Scanning one opens the product, ready to place in the room. In
                the print window choose A4, margins None and scale 100%, or save as PDF for a print shop.
              </p>
            </div>
            <Button size="lg" onClick={() => window.print()} disabled={items.length === 0 || !codes.data}>
              <Printer /> Print or save as PDF
            </Button>
          </div>

          <div className="mt-6 grid gap-6 sm:grid-cols-[auto_1fr]">
            <div>
              <p className="mb-2 text-sm font-medium">Layout</p>
              <div role="radiogroup" aria-label="Layout" className="flex gap-1 rounded-lg bg-[#f4f4f5] p-1">
                {(Object.keys(SHEET_LAYOUTS) as SheetLayout[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={layout === id}
                    onClick={() => setLayout(id)}
                    className={cn(
                      "h-8 rounded-md px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-[#18181b]/20",
                      layout === id ? "bg-white shadow-sm" : "text-[#52525b] hover:text-[#18181b]",
                    )}
                  >
                    {SHEET_LAYOUTS[id].label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-[#71717a]">{spec.hint}.</p>
            </div>
            <div className="flex flex-wrap items-start gap-x-6 gap-y-3 sm:justify-end">
              {site.collections.length > 1 && (
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">Collections</legend>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {site.collections.map((collection) => (
                      <label key={collection.site.slug} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-[#18181b]"
                          checked={chosen === null || chosen.has(collection.site.slug)}
                          onChange={() => toggle(collection.site.slug)}
                        />
                        {collection.site.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {layout !== "labels" && (
                <label className="flex items-center gap-2.5 self-end text-sm font-medium">
                  <Switch checked={prices} onCheckedChange={setPrices} /> Prices
                </label>
              )}
            </div>
          </div>
        </div>
      </div>

      <p className="py-4 text-center text-xs text-[#71717a] print:hidden" aria-live="polite">
        {items.length === 0 ? "Choose at least one collection." : `${items.length} ${items.length === 1 ? "code" : "codes"} on ${pages.length} ${pages.length === 1 ? "page" : "pages"}`}
      </p>

      <div className="overflow-x-auto pb-12 print:overflow-visible print:pb-0">
        <div className="mx-auto flex w-[210mm] flex-col gap-6 print:gap-0">
          {pages.map((page, index) => (
            <section
              key={index}
              aria-label={`Page ${index + 1}`}
              className="h-[297mm] w-[210mm] overflow-hidden bg-white shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_-12px_rgba(0,0,0,0.18)] [print-color-adjust:exact] print:shadow-none [&:not(:last-child)]:break-after-page"
            >
              <div className={cn("grid h-full", layout === "cards" && "grid-cols-2 grid-rows-3", layout === "labels" && "grid-cols-3 grid-rows-7")}>
                {page.map((item) => {
                  const qr = codes.data?.get(item.product.id) ?? null;
                  const price = prices ? formatPrice(item.product.price, item.product.currency) : null;
                  if (layout === "cards") return <Card key={item.product.id} item={item} qr={qr} price={price} brand={site.brand.name} />;
                  if (layout === "labels") return <LabelCell key={item.product.id} item={item} qr={qr} />;
                  return <Poster key={item.product.id} item={item} qr={qr} price={price} brand={site.brand.name} />;
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function Code({ src, className }: { src: string | null; className: string }) {
  return src ? <img src={src} alt="" className={cn("block", className)} /> : <div className={cn("bg-[#f4f4f5]", className)} />;
}

/** 105 × 99 mm, with a light cut line. */
function Card({ item, qr, price, brand }: { item: SheetItem; qr: string | null; price: string | null; brand: string }) {
  const { product } = item;
  return (
    <article className="flex flex-col border-[0.2mm] border-dashed border-[#d4d4d8] p-[8mm]">
      <div className="flex items-center gap-[4mm]">
        {product.posterUrl && <img src={product.posterUrl} alt="" className="size-[18mm] shrink-0 rounded-[2mm] bg-[#f4f4f5] object-contain" />}
        <div className="min-w-0">
          <h2 className="line-clamp-2 text-[13pt] leading-tight font-semibold">{product.name}</h2>
          {price && <p className="mt-[1mm] text-[11pt] text-[#3f3f46]">{price}</p>}
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center">
        <Code src={qr} className="size-[42mm]" />
      </div>
      <p className="text-center text-[8.5pt] leading-snug text-[#3f3f46]">{SCAN_LINE}</p>
      <p className="mt-[0.8mm] text-center text-[7.5pt] text-[#71717a]">{brand}</p>
    </article>
  );
}

/** 70 × 42.4 mm. */
function LabelCell({ item, qr }: { item: SheetItem; qr: string | null }) {
  return (
    <article className="flex items-center gap-[3mm] border-[0.2mm] border-dashed border-[#e4e4e7] px-[4mm]">
      <Code src={qr} className="size-[30mm] shrink-0" />
      <div className="min-w-0">
        <h2 className="line-clamp-3 text-[9pt] leading-tight font-semibold">{item.product.name}</h2>
        <p className="mt-[1.5mm] text-[7pt] leading-snug text-[#52525b]">Scan to see it in your room</p>
      </div>
    </article>
  );
}

function Poster({ item, qr, price, brand }: { item: SheetItem; qr: string | null; price: string | null; brand: string }) {
  return (
    <article className="flex h-full flex-col items-center px-[20mm] pt-[22mm] pb-[18mm] text-center">
      <p className="text-[13pt] font-medium text-[#52525b]">{brand}</p>
      <h2 className="mt-[6mm] line-clamp-2 text-[34pt] leading-[1.08] font-semibold tracking-[-0.02em]">{item.product.name}</h2>
      {price && <p className="mt-[4mm] text-[18pt] text-[#3f3f46]">{price}</p>}
      <div className="flex flex-1 items-center justify-center">
        <Code src={qr} className="size-[115mm]" />
      </div>
      <p className="text-[19pt] leading-snug font-semibold">See it in your room</p>
      <p className="mt-[2.5mm] max-w-[140mm] text-[12pt] leading-relaxed text-[#52525b]">
        Point your phone&apos;s camera at the code and tap the link. No app needed.
      </p>
    </article>
  );
}
