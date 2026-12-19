/** Laying out a brand's products as QR codes on A4 pages, for printing. */

import type { BrandSite, SharedProduct } from "@/lib/catalog/snapshot";

export type SheetLayout = "cards" | "labels" | "posters";

export const SHEET_LAYOUTS: Record<SheetLayout, { label: string; perPage: number; columns: number; hint: string }> = {
  cards: { label: "Cards", perPage: 6, columns: 2, hint: "6 per page with picture and price, for shelves and tables" },
  labels: { label: "Labels", perPage: 21, columns: 3, hint: "21 small labels per page, for sticker sheets and price tags" },
  posters: { label: "Posters", perPage: 1, columns: 1, hint: "One large code per page, for stands and windows" },
};

export interface SheetItem {
  product: SharedProduct;
  collection: string;
}

/** Every live product in the chosen collections, in website order, each once. */
export function sheetItems(site: BrandSite, collections: ReadonlySet<string> | null): SheetItem[] {
  const seen = new Set<string>();
  const items: SheetItem[] = [];
  for (const collection of site.collections) {
    if (collections && !collections.has(collection.site.slug)) continue;
    for (const product of collection.products) {
      if (seen.has(product.id)) continue;
      seen.add(product.id);
      items.push({ product, collection: collection.site.name });
    }
  }
  return items;
}

/** Splits items into pages. */
export function paginate<T>(items: readonly T[], perPage: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}
