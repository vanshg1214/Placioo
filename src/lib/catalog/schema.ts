import { z } from "zod";

/**
 * A project's sharing settings, schema version 2.
 *
 * Sharing is AR-first: every Active product with a model gets a public link and
 * embed codes. The catalogue (a simple page listing the shared products) is
 * optional and off until the owner asks for one.
 *
 * Parsing is forgiving: every field falls back to its default, so old data
 * (including version 1 website-builder drafts) always opens.
 */

export const CATALOG_CONFIG_VERSION = 2;

export const CATALOGUE_LAYOUTS = ["grid", "list", "showcase"] as const;
export type CatalogueLayout = (typeof CATALOGUE_LAYOUTS)[number];

export const CATALOGUE_FONTS = ["sans", "serif"] as const;
export type CatalogueFont = (typeof CATALOGUE_FONTS)[number];

export const CATALOGUE_LIMITS = {
  heading: 80,
  intro: 400,
  arLabel: 30,
} as const;

const hex = (fallback: string) => z.string().regex(/^#[0-9a-fA-F]{6}$/).catch(fallback);
// Fallbacks are functions so every parse gets fresh objects (a shared default would leak edits between configs).
const ids = z.array(z.string().min(1).max(64)).max(500).catch(() => []);
const defaultTheme = () => ({ background: "#ffffff", surface: "#f4f4f5", text: "#18181b", accent: "#18181b", accentText: "#ffffff" });

export const catalogueThemeSchema = z
  .object({
    background: hex("#ffffff"),
    surface: hex("#f4f4f5"),
    text: hex("#18181b"),
    accent: hex("#18181b"),
    accentText: hex("#ffffff"),
  })
  .catch(defaultTheme);
export type CatalogueTheme = z.infer<typeof catalogueThemeSchema>;

export const catalogConfigSchema = z.object({
  version: z.literal(CATALOG_CONFIG_VERSION).catch(CATALOG_CONFIG_VERSION),
  catalogue: z
    .object({
      /** Whether the catalogue page is public. Product links and embeds work either way. */
      enabled: z.boolean().catch(false),
      heading: z.string().max(CATALOGUE_LIMITS.heading).catch(""),
      intro: z.string().max(CATALOGUE_LIMITS.intro).catch(""),
      layout: z.enum(CATALOGUE_LAYOUTS).catch("grid"),
      columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).catch(3),
      font: z.enum(CATALOGUE_FONTS).catch("sans"),
      showPrice: z.boolean().catch(true),
      theme: catalogueThemeSchema,
      /** Products on the catalogue page, in order. Empty = every shared product, in project order. */
      productOrder: ids,
    })
    .catch(() => ({
      enabled: false,
      heading: "",
      intro: "",
      layout: "grid" as const,
      columns: 3 as const,
      font: "sans" as const,
      showPrice: true,
      theme: defaultTheme(),
      productOrder: [],
    })),
  /** Label of the AR button everywhere (product page, catalogue, embeds without their own label). */
  arLabel: z.string().min(1).max(CATALOGUE_LIMITS.arLabel).catch("View in your room"),
  /** Active products the owner chose not to share. */
  hiddenProducts: ids,
});

export type CatalogConfig = z.infer<typeof catalogConfigSchema>;
export type CatalogueSettings = CatalogConfig["catalogue"];

export function createDefaultCatalogConfig(): CatalogConfig {
  return catalogConfigSchema.parse({});
}

/** Validates stored data. Never throws: anything invalid becomes its default. */
export function parseCatalogConfig(input: unknown): CatalogConfig {
  const value = typeof input === "object" && input !== null && !Array.isArray(input) ? input : {};
  return catalogConfigSchema.parse(value);
}

/**
 * Logo and favicon files uploaded by the old website builder (version 1). Not
 * used any more, but deleting a project must still delete them.
 */
export function legacyBrandingPaths(raw: unknown): string[] {
  const branding = (raw as { branding?: { logoPath?: unknown; faviconPath?: unknown } } | null)?.branding;
  return [branding?.logoPath, branding?.faviconPath].filter((path): path is string => typeof path === "string" && path.length > 0);
}
