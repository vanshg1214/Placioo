import { z } from "zod";

import { CATALOGUE_LIMITS, type CatalogueSettings } from "@/lib/catalog/schema";

/**
 * AI catalogue drafts: the owner describes the page they want, the AI picks the
 * heading, intro, layout, typeface, colours and product order. Shared by the
 * Share screen (builds the request, applies the answer) and the server route
 * (validates, asks the model). No SDK import, so this file is browser-safe.
 *
 * The AI only chooses settings. Product names, descriptions and prices always
 * come from the owner's own products and are never rewritten.
 */

export const AI_CATALOGUE_FEATURE = "catalogue";
export const AI_CATALOGUE_ENDPOINT = "/api/ai/catalogue";
export const AI_CATALOGUE_MAX_PRODUCTS = 60;

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const aiCatalogueRequestSchema = z.object({
  projectId: z.string().uuid(),
  prompt: z.string().trim().min(3, "Describe the page you want.").max(1500),
  projectName: z.string().max(200),
  products: z
    .array(
      z.object({
        name: z.string().max(200),
        description: z.string().max(600),
        price: z.number().finite().nullable(),
        currency: z.string().max(8),
        category: z.string().max(120).nullable(),
      }),
    )
    .min(1, "Share at least one product first.")
    .max(AI_CATALOGUE_MAX_PRODUCTS),
  /** The current settings, so a request like "make it darker" changes only that. */
  current: z.object({
    heading: z.string().max(CATALOGUE_LIMITS.heading),
    intro: z.string().max(CATALOGUE_LIMITS.intro),
    layout: z.enum(["grid", "list", "showcase"]),
    columns: z.union([z.literal(2), z.literal(3), z.literal(4)]),
    font: z.enum(["sans", "serif"]),
    showPrice: z.boolean(),
    theme: z.object({ background: hexColor, surface: hexColor, text: hexColor, accent: hexColor, accentText: hexColor }),
    /** Product numbers (1-based, as listed) in the current order. */
    order: z.array(z.number().int()).max(AI_CATALOGUE_MAX_PRODUCTS),
  }),
});
export type AiCatalogueRequest = z.infer<typeof aiCatalogueRequestSchema>;

/** Flat on purpose: small grammars compile fast and never hit the structured-output size limit. */
export const aiCatalogueOutputSchema = z.object({
  heading: z.string().describe(`Page heading, at most ${CATALOGUE_LIMITS.heading} characters`),
  intro: z.string().describe(`One or two short sentences under the heading, at most ${CATALOGUE_LIMITS.intro} characters; empty for none`),
  layout: z.enum(["grid", "list", "showcase"]),
  columns: z.number().int().describe("Grid columns on wide screens: 2, 3 or 4"),
  font: z.enum(["sans", "serif"]),
  show_price: z.boolean(),
  background: z.string().describe("Page background, #rrggbb"),
  surface: z.string().describe("Panels and the 3D view backdrop, #rrggbb, a little different from the background"),
  text: z.string().describe("Text colour, #rrggbb, readable on the background"),
  accent: z.string().describe("AR button colour, #rrggbb"),
  accent_text: z.string().describe("Text on the AR button, #rrggbb, readable on the accent"),
  order: z.array(z.number().int()).describe("Every product number, in the order to show them"),
  summary: z.string().describe("One short sentence for the owner saying what you made, in plain words"),
});
export type AiCatalogueOutput = z.infer<typeof aiCatalogueOutputSchema>;

export type CatalogueDraft = Omit<CatalogueSettings, "enabled" | "productOrder"> & {
  /** Product numbers (1-based) in order, every product exactly once. */
  order: number[];
};

export interface AiCatalogueResponse {
  draft: CatalogueDraft;
  summary: string;
  /** Requests left this month; null where usage isn't metered (local development). */
  remaining: number | null;
}

/* ---------------------------------------------------------------- colour safety */

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const DARK = "#18181b";
const LIGHT = "#ffffff";

/** Keeps a colour if it reads well on `on` (WCAG AA, 4.5:1); otherwise the better of near-black and white. */
export function readableOn(color: string, on: string): string {
  if (contrastRatio(color, on) >= 4.5) return color;
  return contrastRatio(DARK, on) >= contrastRatio(LIGHT, on) ? DARK : LIGHT;
}

const asHex = (value: string, fallback: string) => (/^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim().toLowerCase() : fallback);

/* ---------------------------------------------------------------- answer → settings */

/**
 * Turns the model's answer into safe settings: lengths clipped, unknown values
 * replaced by the current ones, every product listed exactly once, and text
 * always readable on its background.
 */
export function sanitizeCatalogueDraft(output: AiCatalogueOutput, request: AiCatalogueRequest): CatalogueDraft {
  const { current } = request;
  const count = request.products.length;

  const background = asHex(output.background, current.theme.background);
  const surface = asHex(output.surface, current.theme.surface);
  const accent = asHex(output.accent, current.theme.accent);
  // The text has to read on both the page and the panels.
  let text = readableOn(asHex(output.text, current.theme.text), background);
  if (contrastRatio(text, surface) < 4.5) text = readableOn(text, surface);

  const seen = new Set<number>();
  const order = output.order.filter((n) => Number.isInteger(n) && n >= 1 && n <= count && !seen.has(n) && seen.add(n));
  for (let n = 1; n <= count; n += 1) if (!seen.has(n)) order.push(n); // anything the model forgot keeps its place at the end

  return {
    heading: output.heading.trim().slice(0, CATALOGUE_LIMITS.heading) || current.heading || request.projectName.slice(0, CATALOGUE_LIMITS.heading),
    intro: output.intro.trim().slice(0, CATALOGUE_LIMITS.intro),
    layout: output.layout,
    columns: output.columns === 2 || output.columns === 4 ? output.columns : 3,
    font: output.font,
    showPrice: output.show_price,
    theme: { background, surface, text, accent, accentText: readableOn(asHex(output.accent_text, LIGHT), accent) },
    order,
  };
}
