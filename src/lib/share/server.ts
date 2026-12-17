import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { cache } from "react";

import { validateSiteSlug } from "@/lib/catalog/slug";
import { findSharedProduct, parseSnapshot, type ShareSnapshot } from "@/lib/catalog/snapshot";
import { env } from "@/lib/env";

/**
 * Server-side access for PUBLIC pages (product links, embeds, the catalogue).
 *
 * Visitors are anonymous, and the database lets the anonymous role do exactly
 * one thing: call `get_published_site(slug)`, which returns the frozen snapshot
 * of a live project (or null). No table is readable, no service-role key is
 * used, and the result is validated again here before anything renders.
 *
 * In local development mode there is no server-side data (it lives in the
 * browser), so this returns undefined and the page loads it in the browser.
 */
export const getPublishedSnapshot = cache(async (rawSlug: string): Promise<ShareSnapshot | null | undefined> => {
  if (env.backend !== "supabase" || !env.supabaseUrl || !env.supabaseAnonKey) return undefined;
  const slug = rawSlug.toLowerCase();
  if (validateSiteSlug(slug)) return null; // malformed or reserved addresses never reach the database

  const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc("get_published_site", { p_slug: slug });
  // A database failure is NOT "this doesn't exist": surface it as an error, not a 404.
  if (error) throw new Error("Couldn't load this page. Please try again in a moment.");
  return parseSnapshot(data);
});

/** Titles, descriptions and social previews (WhatsApp, iMessage...) for a public page. */
export async function shareMetadata(site: string, productSlug?: string): Promise<Metadata> {
  const snapshot = await getPublishedSnapshot(site);
  if (snapshot === undefined) return { title: "3D and AR", robots: { index: false } };
  if (!snapshot) return { title: "Not found", robots: { index: false, follow: false } };

  const product = productSlug ? findSharedProduct(snapshot, productSlug) : undefined;
  if (productSlug && !product) return { title: "Not found", robots: { index: false, follow: false } };

  const title = product ? `${product.name} · ${snapshot.site.name}` : snapshot.catalogue?.heading || snapshot.site.name;
  const description = (product?.description || snapshot.catalogue?.intro || `See ${snapshot.site.name} in 3D and in your room with AR.`).slice(0, 200);
  const image = product?.posterUrl ?? snapshot.products.find((p) => p.posterUrl)?.posterUrl ?? undefined;

  return {
    title: { absolute: title },
    description,
    openGraph: { title, description, siteName: snapshot.site.name, type: "website", images: image ? [{ url: image }] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}
