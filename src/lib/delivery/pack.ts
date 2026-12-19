import QRCode from "qrcode";

import { qrTargetUrl } from "@/lib/share/qr-target";

import type { BrandSite, ShareSnapshot, SharedProduct } from "@/lib/catalog/snapshot";
import { PUBLIC_ROUTES } from "@/lib/constants";
import {
  arButtonSnippet,
  arLinkSnippet,
  collectionIframeSnippet,
  collectionWidgetSnippet,
  DEFAULT_COLLECTION_WIDGET,
  DEFAULT_MODEL_EMBED,
  modelIframeSnippet,
} from "@/lib/share/snippets";
import { createZip, type ZipEntry } from "./zip";

/**
 * The AR files pack: one ZIP with everything a brand needs to use its products
 * anywhere, without logging in. Per product: the 3D model (GLB, for Android and
 * the web), the iPhone AR file (USDZ), the poster picture, QR codes and the code
 * for its website. At the top: a README, a spreadsheet of every link and the
 * QR code of the brand's website.
 *
 * Built in the browser from the public files of the live collections.
 */

export type PackItem =
  | { path: string; kind: "file"; url: string; /** Shown in the README when the file couldn't be fetched. */ label: string }
  | { path: string; kind: "text"; text: string }
  | { path: string; kind: "qr-png" | "qr-svg"; url: string };

const QR_COLORS = { dark: "#0a0a0b", light: "#ffffff" };

/** A file-system-safe name: what the addresses already are, but never empty. */
const safeName = (value: string, fallback: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || fallback;

const csvCell = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** The extension of a public file from its address ("…/poster.webp?v=2" → "webp"), or the fallback. */
function extensionOf(url: string, fallback: string): string {
  const match = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url.startsWith("blob:") ? "" : url);
  return match ? match[1].toLowerCase() : fallback;
}

export function packFolderName(site: BrandSite): string {
  return `${safeName(site.brand.slug, "brand")}-3d-and-ar`;
}

export function productPageUrl(origin: string, brand: string, product: SharedProduct): string {
  return `${origin}${PUBLIC_ROUTES.product(brand, product.slug)}`;
}

/** The code for one product's website, with a sentence on where each part goes. */
export function websiteCodeText(origin: string, brand: string, product: SharedProduct, arLabel: string): string {
  const button = { label: arLabel, color: "#18181b", textColor: "#ffffff", shape: "pill" as const };
  return [
    `${product.name}: code for your website`,
    "",
    "Paste one of these into your product page (Shopify: Custom Liquid block; WordPress: Custom HTML block; Wix and Squarespace: Embed code).",
    "",
    "1) 3D viewer: shows the product in 3D, with a 'View in your room' button on phones.",
    "",
    modelIframeSnippet(origin, brand, product.slug, product.name, DEFAULT_MODEL_EMBED),
    "",
    "2) AR button only: opens the product in the visitor's room straight away on phones.",
    "",
    arButtonSnippet(origin, brand, product.slug, button),
    "",
    "3) AR button for website builders that don't allow scripts: a plain link that does the same.",
    "",
    arLinkSnippet(origin, brand, product.slug, button),
    "",
  ].join("\n");
}

function readme(site: BrandSite, origin: string, folder: string): string {
  const websiteUrl = `${origin}${PUBLIC_ROUTES.brand(site.brand.slug)}`;
  const count = site.collections.reduce((sum, c) => sum + c.products.length, 0);
  return [
    `${site.brand.name}: 3D and AR files`,
    "",
    `Your website: ${websiteUrl}`,
    `${count} ${count === 1 ? "product" : "products"} in ${site.collections.length} ${site.collections.length === 1 ? "collection" : "collections"}.`,
    "",
    "What's in this folder",
    "",
    "- links.csv: every product with its link, 3D viewer address and file names. Opens in Excel, Numbers or Google Sheets.",
    "- website-qr.png / .svg: QR code of your website, for print.",
    "- One folder per collection, with collection-widget.txt (the whole collection on your website), then one per product, with:",
    "    model.glb      the 3D model. Works on Android, on the web and in most 3D tools.",
    "    model.usdz     the iPhone and iPad AR file (AR Quick Look). Missing if it couldn't be made.",
    "    poster.*       a picture of the product.",
    "    qr-code.png    QR code of the product's page, for print and packaging. qr-code.svg scales to any size.",
    "    website-code.txt  copy-and-paste code to add the 3D viewer or an AR button to your own website.",
    "",
    "The links and QR codes keep working while the products are shared. If a product is changed, its link shows the",
    "new version straight away; the files in this folder are a copy from the day you downloaded it.",
    "",
    `Folder: ${folder}`,
    "",
  ].join("\n");
}

/** Everything that goes into the pack, in order. Pure, so it can be tested without fetching anything. */
export function planArPack(site: BrandSite, origin: string): { folder: string; items: PackItem[] } {
  const folder = packFolderName(site);
  const brand = site.brand.slug;
  const items: PackItem[] = [
    { path: `${folder}/README.txt`, kind: "text", text: readme(site, origin, folder) },
    { path: `${folder}/website-qr.png`, kind: "qr-png", url: `${origin}${PUBLIC_ROUTES.brand(brand)}` },
    { path: `${folder}/website-qr.svg`, kind: "qr-svg", url: `${origin}${PUBLIC_ROUTES.brand(brand)}` },
  ];

  const rows = [["Collection", "Product", "Price", "Currency", "Product page", "3D viewer (for websites)", "3D model", "iPhone AR file", "Picture"]];
  const usedCollections = new Set<string>();

  for (const collection of site.collections) {
    let collectionDir = safeName(collection.site.slug, "collection");
    while (usedCollections.has(collectionDir)) collectionDir += "-2";
    usedCollections.add(collectionDir);
    const usedProducts = new Set<string>();
    items.push({
      path: `${folder}/${collectionDir}/collection-widget.txt`,
      kind: "text",
      text: [
        `${collection.site.name}: the whole collection on your website`,
        "",
        "Paste this where the products should appear. It shows every product in a grid; visitors tap one to see it in 3D and in their room.",
        "",
        collectionWidgetSnippet(origin, brand, collection.site.slug, DEFAULT_COLLECTION_WIDGET),
        "",
        "For website builders that don't allow scripts (fixed height):",
        "",
        collectionIframeSnippet(origin, brand, collection.site.slug, collection.site.name, DEFAULT_COLLECTION_WIDGET),
        "",
      ].join("\n"),
    });

    for (const product of collection.products) {
      let productDir = safeName(product.slug, "product");
      while (usedProducts.has(productDir)) productDir += "-2";
      usedProducts.add(productDir);
      const dir = `${folder}/${collectionDir}/${productDir}`;
      const page = productPageUrl(origin, brand, product);
      const poster = product.posterUrl ? `poster.${extensionOf(product.posterUrl, "webp")}` : "";

      items.push({ path: `${dir}/model.glb`, kind: "file", url: product.model.url, label: `${product.name}: 3D model` });
      if (product.usdzUrl) items.push({ path: `${dir}/model.usdz`, kind: "file", url: product.usdzUrl, label: `${product.name}: iPhone AR file` });
      if (product.posterUrl) items.push({ path: `${dir}/${poster}`, kind: "file", url: product.posterUrl, label: `${product.name}: picture` });
      items.push({ path: `${dir}/qr-code.png`, kind: "qr-png", url: qrTargetUrl(page) });
      items.push({ path: `${dir}/qr-code.svg`, kind: "qr-svg", url: qrTargetUrl(page) });
      items.push({ path: `${dir}/website-code.txt`, kind: "text", text: websiteCodeText(origin, brand, product, collection.site.arLabel) });

      rows.push([
        collection.site.name,
        product.name,
        product.price === null ? "" : String(product.price),
        product.price === null ? "" : product.currency,
        page,
        `${origin}${PUBLIC_ROUTES.embedModel(brand, product.slug)}`,
        `${collectionDir}/${productDir}/model.glb`,
        product.usdzUrl ? `${collectionDir}/${productDir}/model.usdz` : "",
        poster ? `${collectionDir}/${productDir}/${poster}` : "",
      ]);
    }
  }

  // A byte-order mark so Excel reads accented names correctly.
  items.splice(1, 0, { path: `${folder}/links.csv`, kind: "text", text: `﻿${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n` });
  return { folder, items };
}

export interface PackProgress {
  done: number;
  total: number;
}

export interface BuiltPack {
  blob: Blob;
  fileName: string;
  /** Files that couldn't be fetched (named in MISSING.txt inside the pack). */
  missing: string[];
}

async function qrPng(url: string): Promise<Uint8Array> {
  const dataUrl = await QRCode.toDataURL(url, { margin: 2, width: 1024, color: QR_COLORS, errorCorrectionLevel: "M" });
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

const defaultFetch = async (url: string): Promise<Uint8Array> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

/**
 * Fetches every file (a few at a time) and zips the pack. A file that can't be
 * fetched doesn't fail the pack: it's left out and named in MISSING.txt.
 */
export async function buildArPack(
  site: BrandSite,
  origin: string,
  { onProgress, fetchBytes = defaultFetch, concurrency = 4 }: { onProgress?: (p: PackProgress) => void; fetchBytes?: (url: string) => Promise<Uint8Array>; concurrency?: number } = {},
): Promise<BuiltPack> {
  const { folder, items } = planArPack(site, origin);
  const encoder = new TextEncoder();
  const results: (ZipEntry | null)[] = new Array(items.length).fill(null);
  const missing: string[] = [];
  let done = 0;
  let next = 0;
  onProgress?.({ done, total: items.length });

  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      const item = items[index];
      try {
        let data: Uint8Array;
        if (item.kind === "text") data = encoder.encode(item.text);
        else if (item.kind === "qr-svg") data = encoder.encode(await QRCode.toString(item.url, { type: "svg", margin: 2, color: QR_COLORS }));
        else if (item.kind === "qr-png") data = await qrPng(item.url);
        else data = await fetchBytes(item.url);
        results[index] = { path: item.path, data };
      } catch {
        missing.push(item.kind === "file" ? item.label : item.path);
      }
      done += 1;
      onProgress?.({ done, total: items.length });
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

  const entries = results.filter((entry): entry is ZipEntry => entry !== null);
  if (missing.length > 0) {
    const note = ["These files couldn't be downloaded. Try again later, or open the product's link instead:", "", ...missing.map((m) => `- ${m}`), ""].join("\n");
    entries.push({ path: `${folder}/MISSING.txt`, data: encoder.encode(note) });
  }
  return { blob: createZip(entries), fileName: `${folder}.zip`, missing };
}

/** The collections of a brand that have products to pack. */
export function packableCollections(site: BrandSite): ShareSnapshot[] {
  return site.collections.filter((collection) => collection.products.length > 0);
}
