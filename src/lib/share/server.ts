import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { cache } from "react";

import { validateSiteSlug } from "@/lib/catalog/slug";
import { findSharedProduct, parseBrandCollection, parseBrandKit, parseBrandSite, type BrandKit, type BrandSite, type ShareSnapshot } from "@/lib/catalog/snapshot";
import { isKitToken } from "@/lib/delivery/kit-token";
import { env } from "@/lib/env";

/**
 * Server-side access for PUBLIC pages (product links, embeds, catalogues, the brand page).
 *
 * Visitors are anonymous, and the database lets the anonymous role do exactly
 * three things: `get_brand_product`, `get_brand_collection` and `get_brand_site`,
 * which return frozen snapshots of live collections (or null). No table is
 * readable, no service-role key is used, and results are validated again here.
 *
 * In local development mode there is no server-side data (it lives in the
 * browser), so these return undefined and the page loads it in the browser.
 */

const isAddress = (value: string) => validateSiteSlug(value) === null;
const isProductAddress = (value: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length <= 120;

async function callPublic(name: string, args: Record<string, string>): Promise<unknown> {
  const supabase = createClient(env.supabaseUrl!, env.supabaseAnonKey!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc(name, args);
  // A database failure is NOT "this doesn't exist": surface it as an error, not a 404.
  if (error) throw new Error("Couldn't load this page. Please try again in a moment.");
  return data;
}

const serverSide = () => env.backend === "supabase" && Boolean(env.supabaseUrl && env.supabaseAnonKey);

/** The live collection that shares this product. */
export const getProductSnapshot = cache(async (rawBrand: string, rawProduct: string): Promise<ShareSnapshot | null | undefined> => {
  if (!serverSide()) return undefined;
  const [brand, product] = [rawBrand.toLowerCase(), rawProduct.toLowerCase()];
  if (!isAddress(brand) || !isProductAddress(product)) return null; // malformed addresses never reach the database
  return parseBrandCollection(await callPublic("get_brand_product", { p_brand: brand, p_product: product }));
});

/** One live collection (its catalogue page). */
export const getCollectionSnapshot = cache(async (rawBrand: string, rawCollection: string): Promise<ShareSnapshot | null | undefined> => {
  if (!serverSide()) return undefined;
  const [brand, collection] = [rawBrand.toLowerCase(), rawCollection.toLowerCase()];
  if (!isAddress(brand) || !isAddress(collection)) return null;
  return parseBrandCollection(await callPublic("get_brand_collection", { p_brand: brand, p_collection: collection }));
});

/** The brand with its live collections (the brand page). */
export const getBrandSite = cache(async (rawBrand: string): Promise<BrandSite | null | undefined> => {
  if (!serverSide()) return undefined;
  const brand = rawBrand.toLowerCase();
  if (!isAddress(brand)) return null;
  return parseBrandSite(await callPublic("get_brand_site", { p_brand: brand }));
});

/** A client delivery page, by its private code. */
export const getBrandKit = cache(async (token: string): Promise<BrandKit | null | undefined> => {
  if (!serverSide()) return undefined;
  if (!isKitToken(token)) return null;
  return parseBrandKit(await callPublic("get_brand_kit", { p_token: token }));
});

const NOT_FOUND: Metadata = { title: "Not found", robots: { index: false, follow: false } };
const LOCAL: Metadata = { title: "3D and AR", robots: { index: false } };

function socialMetadata(title: string, description: string, siteName: string, image: string | null | undefined): Metadata {
  return {
    title: { absolute: title },
    description: description.slice(0, 200),
    openGraph: { title, description: description.slice(0, 200), siteName, type: "website", images: image ? [{ url: image }] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title, description: description.slice(0, 200), images: image ? [image] : undefined },
  };
}

/** Titles, descriptions and social previews (WhatsApp, iMessage...) for a product page. */
export async function productMetadata(brand: string, productSlug: string): Promise<Metadata> {
  const snapshot = await getProductSnapshot(brand, productSlug);
  if (snapshot === undefined) return LOCAL;
  const product = snapshot && findSharedProduct(snapshot, productSlug);
  if (!snapshot || !product) return NOT_FOUND;
  const brandName = snapshot.site.brand.name;
  return socialMetadata(
    `${product.name} · ${brandName}`,
    product.description || `See ${product.name} in 3D and in your room with AR.`,
    brandName,
    product.posterUrl,
  );
}

export async function collectionMetadata(brand: string, collection: string): Promise<Metadata> {
  const snapshot = await getCollectionSnapshot(brand, collection);
  if (snapshot === undefined) return LOCAL;
  if (!snapshot?.catalogue) return NOT_FOUND;
  const brandName = snapshot.site.brand.name;
  return socialMetadata(
    `${snapshot.catalogue.heading || snapshot.site.name} · ${brandName}`,
    snapshot.catalogue.intro || `See ${brandName}'s ${snapshot.site.name} in 3D and in your room with AR.`,
    brandName,
    snapshot.products.find((p) => p.posterUrl)?.posterUrl,
  );
}

export async function brandMetadata(brand: string): Promise<Metadata> {
  const site = await getBrandSite(brand);
  if (site === undefined) return LOCAL;
  if (!site) return NOT_FOUND;
  return socialMetadata(
    site.brand.name,
    site.brand.site.intro.trim() || site.brand.description || `See ${site.brand.name}'s products in 3D and in your room with AR.`,
    site.brand.name,
    site.collections.flatMap((c) => c.products).find((p) => p.posterUrl)?.posterUrl,
  );
}

/** Delivery pages are private: never indexed, no social preview beyond the title. */
export async function kitMetadata(token: string): Promise<Metadata> {
  const kit = await getBrandKit(token);
  if (kit === undefined) return { title: "3D and AR kit", robots: { index: false, follow: false } };
  if (!kit) return NOT_FOUND;
  return { title: { absolute: `${kit.site.brand.name}: 3D and AR kit` }, robots: { index: false, follow: false } };
}
