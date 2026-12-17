import { slugify } from "@/lib/utils/slug";

/**
 * A project's public address: the first part of its links (`/p/<address>/<product>`).
 * The reserved list mirrors the database constraint in migration 5: these words
 * can never be an address, so they stay free for the platform's own routes.
 */
export const SITE_SLUG_MIN = 3;
export const SITE_SLUG_MAX = 40;

export const RESERVED_SLUGS: readonly string[] = [
  "admin", "api", "app", "assets", "auth", "ar", "billing", "catalog", "dashboard", "docs", "editor", "help",
  "embed", "login", "logout", "models", "new", "overview", "preview", "projects", "published", "settings", "share", "signup",
  "static", "store", "stores", "studio", "support", "www",
];

/** Why a slug is unusable, in plain words, or null if it is fine (availability is checked separately). */
export function validateSiteSlug(slug: string): string | null {
  if (slug.length < SITE_SLUG_MIN) return `Use at least ${SITE_SLUG_MIN} characters.`;
  if (slug.length > SITE_SLUG_MAX) return `Use at most ${SITE_SLUG_MAX} characters.`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    return "Use lowercase letters, numbers and single hyphens (for example: furniture-collection).";
  }
  if (RESERVED_SLUGS.includes(slug)) return "That address is reserved. Please choose another.";
  return null;
}

/** A starting suggestion from a project or brand name. */
export function suggestSiteSlug(name: string): string {
  const base = slugify(name).slice(0, SITE_SLUG_MAX).replace(/-+$/g, "");
  if (base.length >= SITE_SLUG_MIN && !RESERVED_SLUGS.includes(base)) return base;
  return base.length > 0 ? `${base}-3d`.slice(0, SITE_SLUG_MAX) : "my-products";
}
