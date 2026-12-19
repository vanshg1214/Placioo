"use client";

import { LayoutGrid } from "lucide-react";
import { useState } from "react";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { usePageOrigin } from "@/hooks/use-origin";
import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import {
  collectionIframeSnippet,
  collectionWidgetSnippet,
  DEFAULT_COLLECTION_WIDGET,
  embedCollectionUrl,
  type CollectionWidgetOptions,
} from "@/lib/share/snippets";
import { Segmented } from "./controls";
import { CopyCode } from "./copy-field";

/**
 * The whole collection on the client's own website with one paste: product
 * pictures in a grid, each opening in 3D with its AR button. Shows a live
 * preview of exactly what the code puts on their page.
 */
export function CollectionWidgetCard({ live }: { live: ShareSnapshot }) {
  const origin = usePageOrigin();
  const [options, setOptions] = useState<CollectionWidgetOptions>(DEFAULT_COLLECTION_WIDGET);
  const brand = live.site.brand.slug;
  const set = (patch: Partial<CollectionWidgetOptions>) => setOptions((current) => ({ ...current, ...patch }));

  return (
    <section className="rounded-xl border bg-card p-5 sm:p-6" aria-labelledby="collection-widget">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <LayoutGrid className="size-[1.125rem]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="collection-widget" className="font-semibold">
            Collection widget
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            All {live.products.length} shared products on the client&rsquo;s own website with one paste. Visitors tap a product to see it
            in 3D and place it in their room. New products appear when you update the links.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[18rem_1fr]">
        <div className="space-y-5">
          <Segmented
            label="Products per row"
            value={options.columns}
            options={[
              { value: 2, label: "2" },
              { value: 3, label: "3" },
              { value: 4, label: "4" },
            ]}
            onChange={(columns) => set({ columns })}
          />
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="widget-prices">Show prices</Label>
            <Switch id="widget-prices" checked={options.showPrices} onCheckedChange={(showPrices) => set({ showPrices })} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="widget-transparent">See-through background</Label>
            <Switch id="widget-transparent" checked={options.transparent} onCheckedChange={(transparent) => set({ transparent })} />
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border bg-[repeating-conic-gradient(#f4f4f5_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
          {origin && (
            <iframe
              key={embedCollectionUrl(origin, brand, live.site.slug, options)}
              src={embedCollectionUrl(origin, brand, live.site.slug, options)}
              title="Preview of the collection widget"
              className="block h-[26rem] w-full border-0"
            />
          )}
        </div>
      </div>

      {origin && (
        <div className="mt-6 space-y-4">
          <CopyCode label="Widget: paste where the products should appear" code={collectionWidgetSnippet(origin, brand, live.site.slug, options)} />
          <CopyCode
            label="For website builders that don't allow scripts (fixed height)"
            code={collectionIframeSnippet(origin, brand, live.site.slug, live.site.name, options)}
          />
        </div>
      )}
    </section>
  );
}
