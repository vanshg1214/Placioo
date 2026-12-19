import { z } from "zod";

import { catalogueThemeSchema } from "@/lib/catalog/schema";

/**
 * A brand's website: the page at /p/<brand> listing its live collections.
 *
 * Only settings are stored here. Products, pictures and prices always come from
 * the brand's live collections, so the website never goes out of date. Saving
 * these settings puts them live straight away (no links to rebuild).
 *
 * Parsing is forgiving: every field falls back to its default, so a brand
 * without a website yet (or with old data) always opens.
 */

export const BRAND_SITE_VERSION = 1;

export const BRAND_SITE_LIMITS = {
  heading: 100,
  intro: 400,
  buttonLabel: 30,
  url: 300,
  aboutHeading: 80,
  aboutText: 1500,
  email: 120,
  phone: 40,
  address: 200,
} as const;

export const BRAND_SITE_FONTS = ["sans", "serif"] as const;
export const BRAND_SITE_ALIGNS = ["left", "center"] as const;
export const BRAND_SITE_IMAGE_SHAPES = ["square", "portrait", "landscape"] as const;

export type BrandSiteFont = (typeof BRAND_SITE_FONTS)[number];
export type BrandSiteAlign = (typeof BRAND_SITE_ALIGNS)[number];
export type BrandSiteImageShape = (typeof BRAND_SITE_IMAGE_SHAPES)[number];

const text = (max: number) => z.string().max(max).catch("");
const slugs = z.array(z.string().min(1).max(64)).max(200).catch(() => []);

export const brandSiteSchema = z.object({
  version: z.literal(BRAND_SITE_VERSION).catch(BRAND_SITE_VERSION),
  /** Big text at the top. Empty = the brand's name. */
  heading: text(BRAND_SITE_LIMITS.heading),
  /** A sentence or two under the heading. Empty = the brand's description. */
  intro: text(BRAND_SITE_LIMITS.intro),
  heroAlign: z.enum(BRAND_SITE_ALIGNS).catch("left"),
  /** An optional button under the intro, e.g. "Visit our shop". Shown only with a web address. */
  buttonLabel: text(BRAND_SITE_LIMITS.buttonLabel),
  buttonUrl: text(BRAND_SITE_LIMITS.url),
  /** An optional "about" section near the end. Hidden while its text is empty. */
  aboutHeading: text(BRAND_SITE_LIMITS.aboutHeading),
  aboutText: text(BRAND_SITE_LIMITS.aboutText),
  /** Contact details at the bottom; each one is shown only when filled in. */
  email: text(BRAND_SITE_LIMITS.email),
  phone: text(BRAND_SITE_LIMITS.phone),
  address: text(BRAND_SITE_LIMITS.address),
  website: text(BRAND_SITE_LIMITS.url),
  font: z.enum(BRAND_SITE_FONTS).catch("sans"),
  /** Products per row on wide screens. */
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).catch(4),
  imageShape: z.enum(BRAND_SITE_IMAGE_SHAPES).catch("square"),
  showPrices: z.boolean().catch(true),
  /** Links to each collection at the top of the page. */
  showNav: z.boolean().catch(true),
  theme: catalogueThemeSchema,
  /** Collection addresses in the order to show them. Collections not listed follow, oldest first. */
  collectionOrder: slugs,
  /** Collection addresses left off the website (their links keep working). */
  hiddenCollections: slugs,
});

export type BrandSiteConfig = z.infer<typeof brandSiteSchema>;

export function createDefaultBrandSite(): BrandSiteConfig {
  return brandSiteSchema.parse({});
}

/** Validates stored data. Never throws: anything invalid becomes its default. */
export function parseBrandSiteConfig(input: unknown): BrandSiteConfig {
  const value = typeof input === "object" && input !== null && !Array.isArray(input) ? input : {};
  const parsed = brandSiteSchema.parse(value);
  return {
    ...parsed,
    buttonUrl: safeUrl(parsed.buttonUrl),
    website: safeUrl(parsed.website),
    email: safeEmail(parsed.email),
    phone: safePhone(parsed.phone),
  };
}

/* ---------------------------------------------------------------- safe contact values */

/** Only http(s) links are kept; a bare domain ("oak.co") gets https:// in front. Anything else becomes empty. */
export function safeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (!url.hostname.includes(".")) return "";
    return withScheme.slice(0, BRAND_SITE_LIMITS.url);
  } catch {
    return "";
  }
}

export function safeEmail(value: string): string {
  const trimmed = value.trim();
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(trimmed) ? trimmed.slice(0, BRAND_SITE_LIMITS.email) : "";
}

export function safePhone(value: string): string {
  const trimmed = value.trim();
  return /^\+?[0-9 ()\-.]{5,40}$/.test(trimmed) && /[0-9]{3}/.test(trimmed.replace(/\D/g, "")) ? trimmed : "";
}

/** The address shown for a web link: no scheme, no trailing slash. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** Collections in website order, without hidden ones. Works on anything with a `slug`. */
export function orderCollections<T>(items: readonly T[], config: Pick<BrandSiteConfig, "collectionOrder" | "hiddenCollections">, slugOf: (item: T) => string): T[] {
  const rank = new Map(config.collectionOrder.map((slug, index) => [slug, index]));
  const hidden = new Set(config.hiddenCollections);
  return items
    .map((item, index) => ({ item, index, slug: slugOf(item) }))
    .filter((entry) => !hidden.has(entry.slug))
    .toSorted((a, b) => (rank.get(a.slug) ?? Infinity) - (rank.get(b.slug) ?? Infinity) || a.index - b.index)
    .map((entry) => entry.item);
}
