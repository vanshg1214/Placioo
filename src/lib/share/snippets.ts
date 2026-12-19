import { PUBLIC_ROUTES } from "@/lib/constants";

/**
 * The copy-and-paste code a customer puts on their own website. Kept to the
 * minimum a non-developer can paste into Shopify, WordPress, Wix or plain HTML.
 */

export interface ModelEmbedOptions {
  /** Height in pixels. */
  height: number;
  ar: boolean;
  rotate: boolean;
  transparent: boolean;
}

export type ButtonShape = "pill" | "rounded" | "square";

export interface ArButtonOptions {
  label: string;
  color: string;
  textColor: string;
  shape: ButtonShape;
}

export const DEFAULT_MODEL_EMBED: ModelEmbedOptions = { height: 480, ar: true, rotate: false, transparent: false };

export const MODEL_HEIGHT = { min: 200, max: 1200 } as const;

const escapeAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const clampHeight = (height: number) => Math.round(Math.min(MODEL_HEIGHT.max, Math.max(MODEL_HEIGHT.min, Number.isFinite(height) ? height : 480)));

const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

/** The viewer page an iframe loads, with its options in the address. */
export function embedModelUrl(origin: string, site: string, product: string, options: ModelEmbedOptions): string {
  const params = new URLSearchParams();
  if (!options.ar) params.set("ar", "0");
  if (options.rotate) params.set("rotate", "1");
  if (options.transparent) params.set("bg", "transparent");
  const query = params.toString();
  return `${origin}${PUBLIC_ROUTES.embedModel(site, product)}${query ? `?${query}` : ""}`;
}

/** 3D viewer as a plain iframe: works everywhere, no script needed. */
export function modelIframeSnippet(origin: string, site: string, product: string, name: string, options: ModelEmbedOptions): string {
  return (
    `<iframe src="${escapeAttr(embedModelUrl(origin, site, product, options))}" title="${escapeAttr(`${name} in 3D`)}"\n` +
    `  style="width:100%;height:${clampHeight(options.height)}px;border:0" loading="lazy"\n` +
    `  allow="xr-spatial-tracking; fullscreen" allowfullscreen></iframe>`
  );
}

export function scriptTag(origin: string): string {
  return `<script src="${origin}${PUBLIC_ROUTES.embedScript}" async></script>`;
}

/** The AR button: opens the phone's AR viewer directly. Needs the script once per page. */
export function arButtonSnippet(origin: string, site: string, product: string, options: ArButtonOptions): string {
  const attrs = [`data-placioo-ar="${escapeAttr(`${site}/${product}`)}"`];
  const label = options.label.trim();
  if (label) attrs.push(`data-label="${escapeAttr(label.slice(0, 40))}"`);
  if (isHex(options.color)) attrs.push(`data-color="${options.color}"`);
  if (isHex(options.textColor)) attrs.push(`data-text-color="${options.textColor}"`);
  if (options.shape !== "pill") attrs.push(`data-shape="${options.shape}"`);
  return `<div ${attrs.join(" ")}></div>\n${scriptTag(origin)}`;
}

/** Same AR button, for sites that block scripts: a link to the product page, which starts AR. */
export function arLinkSnippet(origin: string, site: string, product: string, options: ArButtonOptions): string {
  const href = `${origin}${PUBLIC_ROUTES.product(site, product)}?ar=1`;
  const radius = options.shape === "pill" ? "999px" : options.shape === "rounded" ? "10px" : "0";
  const color = isHex(options.color) ? options.color : "#18181b";
  const text = isHex(options.textColor) ? options.textColor : "#ffffff";
  return (
    `<a href="${escapeAttr(href)}" target="_blank" rel="noopener"\n` +
    `  style="display:inline-block;padding:13px 20px;border-radius:${radius};background:${color};color:${text};` +
    `font:600 15px/1.2 system-ui,sans-serif;text-decoration:none">${escapeAttr(options.label.trim() || "View in your room")}</a>`
  );
}

/* ---------------------------------------------------------------- collection widget */

export interface CollectionWidgetOptions {
  /** Products per row on wide screens (phones always show 2). */
  columns: 2 | 3 | 4;
  showPrices: boolean;
  transparent: boolean;
}

export const DEFAULT_COLLECTION_WIDGET: CollectionWidgetOptions = { columns: 3, showPrices: true, transparent: false };

/** The widget page an iframe loads, with its options in the address. */
export function embedCollectionUrl(origin: string, site: string, collection: string, options: CollectionWidgetOptions): string {
  const params = new URLSearchParams();
  if (options.columns !== 3) params.set("cols", String(options.columns));
  if (!options.showPrices) params.set("price", "0");
  if (options.transparent) params.set("bg", "transparent");
  const query = params.toString();
  return `${origin}${PUBLIC_ROUTES.embedCollection(site, collection)}${query ? `?${query}` : ""}`;
}

/** The whole collection on another website. The script sizes it to fit its products, so it never scrolls inside. */
export function collectionWidgetSnippet(origin: string, site: string, collection: string, options: CollectionWidgetOptions): string {
  const attrs = [`data-placioo-collection="${escapeAttr(`${site}/${collection}`)}"`];
  if (options.columns !== 3) attrs.push(`data-columns="${options.columns}"`);
  if (!options.showPrices) attrs.push(`data-prices="false"`);
  if (options.transparent) attrs.push(`data-background="transparent"`);
  return `<div ${attrs.join(" ")}></div>\n${scriptTag(origin)}`;
}

/** Same widget as a plain iframe, for website builders that block scripts (fixed height; it scrolls inside). */
export function collectionIframeSnippet(origin: string, site: string, collection: string, name: string, options: CollectionWidgetOptions, height = 900): string {
  return (
    `<iframe src="${escapeAttr(embedCollectionUrl(origin, site, collection, options))}" title="${escapeAttr(`${name} in 3D`)}"\n` +
    `  style="width:100%;height:${clampHeight(height)}px;border:0" loading="lazy"\n` +
    `  allow="xr-spatial-tracking; fullscreen" allowfullscreen></iframe>`
  );
}
