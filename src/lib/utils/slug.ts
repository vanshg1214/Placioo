const MAX_SLUG_LENGTH = 60;

/** Converts free text to a URL-safe slug. Returns "" if nothing usable remains. */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
}

/**
 * Produces a slug that does not collide with `taken`.
 * "my-shop" → "my-shop-2" → "my-shop-3" …
 */
export function uniqueSlug(input: string, taken: ReadonlySet<string>, fallback = "project"): string {
  const base = slugify(input) || fallback;
  if (!taken.has(base)) return base;

  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base.slice(0, MAX_SLUG_LENGTH - String(suffix).length - 1)}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}
