"use client";

import { ArrowLeft, Box } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { ShareSnapshot, SharedProduct } from "@/lib/catalog/snapshot";
import { PUBLIC_ROUTES } from "@/lib/constants";
import { getBackend } from "@/lib/data";
import type { CollectionWidgetOptions } from "@/lib/share/snippets";
import { cn } from "@/lib/utils";
import { PublicArButton } from "./public-ar-button";
import { PublicLoading } from "./public-states";
import { formatPrice, publicThemeStyle } from "./public-theme";
import { useSharedViewer } from "./shared-viewer";
import { useProductTracking } from "./use-product-tracking";
import { usePublicData } from "./use-public-snapshot";

/* eslint-disable @next/next/no-img-element -- public files of any size, from storage */

const COLUMNS: Record<CollectionWidgetOptions["columns"], string> = {
  2: "grid-cols-2",
  3: "grid-cols-2 @2xl:grid-cols-3",
  4: "grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4",
};

/**
 * A collection inside another website. The embed script listens for the
 * widget's height (`placioo:resize`) so the frame always fits its content, and
 * scrolls the frame into view when a product opens (`placioo:focus`).
 */
export function CollectionWidget({
  brand,
  collection,
  initial,
  options,
}: {
  brand: string;
  collection: string;
  initial: ShareSnapshot | null | undefined;
  options: CollectionWidgetOptions;
}) {
  const snapshot = usePublicData(["collection", brand, collection], initial, () => getBackend().publish.getBrandCollection(brand, collection));

  useEffect(() => {
    if (!options.transparent) return;
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
  }, [options.transparent]);

  if (snapshot === undefined) return <PublicLoading />;
  if (!snapshot || snapshot.products.length === 0) {
    return <div className="p-6 text-center text-sm text-[#71717a]">This collection isn&apos;t available.</div>;
  }
  return <Widget snapshot={snapshot} options={options} />;
}

/** Tells the page around the frame how tall the widget is. */
function useReportHeight(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = ref.current;
    if (!node || window.parent === window) return;
    let last = 0;
    const report = () => {
      const height = Math.ceil(node.getBoundingClientRect().height);
      if (Math.abs(height - last) < 2) return;
      last = height;
      window.parent.postMessage({ type: "placioo:resize", height }, "*");
    };
    const observer = new ResizeObserver(report);
    observer.observe(node);
    report();
    return () => observer.disconnect();
  }, [ref]);
}

function Widget({ snapshot, options }: { snapshot: ShareSnapshot; options: CollectionWidgetOptions }) {
  const root = useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = snapshot.products.find((p) => p.id === openId) ?? null;
  useReportHeight(root);

  function show(product: SharedProduct | null) {
    setOpenId(product?.id ?? null);
    if (window.parent !== window) window.parent.postMessage({ type: "placioo:focus" }, "*");
    else window.scrollTo({ top: 0 });
  }

  const style = publicThemeStyle(snapshot);
  return (
    <div
      ref={root}
      data-public
      className="@container p-1"
      style={{ ...style, background: options.transparent ? "transparent" : style.background }}
    >
      {open ? (
        <Detail product={open} snapshot={snapshot} options={options} onBack={() => show(null)} />
      ) : (
        <ul className={cn("grid gap-x-4 gap-y-7", COLUMNS[options.columns])}>
          {snapshot.products.map((product) => {
            const price = options.showPrices ? formatPrice(product.price, product.currency) : null;
            return (
              <li key={product.id}>
                <button type="button" onClick={() => show(product)} className="group block w-full rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-[var(--pub-accent)]/40">
                  <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl" style={{ background: "var(--pub-surface)" }}>
                    {product.posterUrl ? (
                      <img
                        src={product.posterUrl}
                        alt=""
                        loading="lazy"
                        className="size-full object-contain transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                      />
                    ) : (
                      <Box className="size-8 opacity-40" aria-hidden />
                    )}
                  </div>
                  <p className="mt-2.5 text-[0.9375rem] font-medium">{product.name}</p>
                  {price && <p className="mt-0.5 text-sm opacity-70">{price}</p>}
                  <p className="mt-1 text-[0.8125rem] font-medium opacity-80 group-hover:opacity-100">View in 3D{product.ar ? " and AR" : ""}</p>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Detail({
  product,
  snapshot,
  options,
  onBack,
}: {
  product: SharedProduct;
  snapshot: ShareSnapshot;
  options: CollectionWidgetOptions;
  onBack: () => void;
}) {
  const { viewer, element, canActivate } = useSharedViewer(product, { className: "size-full bg-transparent" });
  const onArStart = useProductTracking(snapshot.site.brand.slug, product.slug, "widget", element);
  const price = options.showPrices ? formatPrice(product.price, product.currency) : null;
  const pageUrl = `${window.location.origin}${PUBLIC_ROUTES.product(snapshot.site.brand.slug, product.slug)}`;
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);

  return (
    <div>
      <button
        ref={back}
        type="button"
        onClick={onBack}
        className="mb-3 inline-flex items-center gap-1.5 rounded-md py-1 text-sm font-medium opacity-75 outline-none hover:opacity-100 focus-visible:ring-3 focus-visible:ring-[var(--pub-accent)]/40"
      >
        <ArrowLeft className="size-4" aria-hidden /> All products
      </button>
      <div className="grid gap-5 @2xl:grid-cols-[1.4fr_1fr] @2xl:items-center @2xl:gap-8">
        <div className="aspect-square overflow-hidden rounded-2xl @2xl:aspect-[4/3]" style={{ background: product.viewer.background ?? "var(--pub-surface)" }}>
          {viewer}
        </div>
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-[-0.015em] @2xl:text-2xl">{product.name}</h2>
          {price && <p className="mt-1 font-medium opacity-80">{price}</p>}
          {product.description && <p className="mt-3 text-[0.9375rem] leading-relaxed opacity-70">{product.description}</p>}
          <PublicArButton product={product} label={snapshot.site.arLabel} viewer={element} canActivate={canActivate} pageUrl={pageUrl} onStart={onArStart} className="mt-5 w-full max-w-xs" />
        </div>
      </div>
    </div>
  );
}
