import { z } from "zod";

import { contrastRatio, readableOn } from "@/lib/ai/catalogue";
import {
  BRAND_SITE_ALIGNS,
  BRAND_SITE_FONTS,
  BRAND_SITE_IMAGE_SHAPES,
  BRAND_SITE_LIMITS,
  safeEmail,
  safePhone,
  safeUrl,
  type BrandSiteConfig,
} from "@/lib/brand-site/schema";

/**
 * The brand website's AI chat: the owner asks for a change in their own words,
 * the AI returns the whole set of website settings plus a short reply. Shared by
 * the Website tab (builds the request, applies the answer) and the server route
 * (validates, asks the model). No SDK import, so this file is browser-safe.
 *
 * The AI only chooses settings. Products, pictures and prices come from the
 * brand's live collections and are never rewritten. Contact details and links
 * are taken only from what the owner typed, never made up.
 */

export const AI_BRAND_SITE_FEATURE = "brand_site";
export const AI_BRAND_SITE_ENDPOINT = "/api/ai/brand-site";
export const AI_BRAND_SITE_MAX_COLLECTIONS = 30;
export const AI_BRAND_SITE_PRODUCTS_PER_COLLECTION = 12;
export const AI_BRAND_SITE_HISTORY = 8;

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const currentSchema = z.object({
  heading: z.string().max(BRAND_SITE_LIMITS.heading),
  intro: z.string().max(BRAND_SITE_LIMITS.intro),
  heroAlign: z.enum(BRAND_SITE_ALIGNS),
  buttonLabel: z.string().max(BRAND_SITE_LIMITS.buttonLabel),
  buttonUrl: z.string().max(BRAND_SITE_LIMITS.url),
  aboutHeading: z.string().max(BRAND_SITE_LIMITS.aboutHeading),
  aboutText: z.string().max(BRAND_SITE_LIMITS.aboutText),
  email: z.string().max(BRAND_SITE_LIMITS.email),
  phone: z.string().max(BRAND_SITE_LIMITS.phone),
  address: z.string().max(BRAND_SITE_LIMITS.address),
  website: z.string().max(BRAND_SITE_LIMITS.url),
  font: z.enum(BRAND_SITE_FONTS),
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  imageShape: z.enum(BRAND_SITE_IMAGE_SHAPES),
  showPrices: z.boolean(),
  showNav: z.boolean(),
  theme: z.object({ background: hexColor, surface: hexColor, text: hexColor, accent: hexColor, accentText: hexColor }),
});

export const aiBrandSiteRequestSchema = z.object({
  brandId: z.string().uuid(),
  prompt: z.string().trim().min(2, "Tell the AI what to change.").max(1500),
  brand: z.object({ name: z.string().max(200), description: z.string().max(600) }),
  /** Every collection of the website, in the current website order. Numbers in the answer refer to this list (1-based). */
  collections: z
    .array(
      z.object({
        name: z.string().max(200),
        hidden: z.boolean(),
        productCount: z.number().int().min(0),
        products: z
          .array(z.object({ name: z.string().max(200), price: z.number().finite().nullable(), currency: z.string().max(8) }))
          .max(AI_BRAND_SITE_PRODUCTS_PER_COLLECTION),
      }),
    )
    .max(AI_BRAND_SITE_MAX_COLLECTIONS),
  /** The conversation so far, oldest first, so "make it a bit darker" has context. */
  history: z
    .array(z.object({ role: z.enum(["owner", "assistant"]), text: z.string().max(1500) }))
    .max(AI_BRAND_SITE_HISTORY),
  current: currentSchema,
});
export type AiBrandSiteRequest = z.infer<typeof aiBrandSiteRequestSchema>;
export type AiBrandSiteCurrent = z.infer<typeof currentSchema>;

/** Flat on purpose: small grammars compile fast and never hit the structured-output size limit. */
export const aiBrandSiteOutputSchema = z.object({
  heading: z.string().describe(`Big heading at the top, at most ${BRAND_SITE_LIMITS.heading} characters; empty to show the brand name`),
  intro: z.string().describe(`One or two sentences under the heading, at most ${BRAND_SITE_LIMITS.intro} characters`),
  hero_align: z.enum(BRAND_SITE_ALIGNS),
  button_label: z.string().describe(`Label of the button under the intro, at most ${BRAND_SITE_LIMITS.buttonLabel} characters; empty for no button`),
  button_url: z.string().describe("Web address the button opens; only one the owner gave, else the current one"),
  about_heading: z.string().describe(`Heading of the about section, at most ${BRAND_SITE_LIMITS.aboutHeading} characters`),
  about_text: z.string().describe(`About section text, at most ${BRAND_SITE_LIMITS.aboutText} characters; empty hides the section`),
  email: z.string().describe("Contact email; only one the owner gave, else the current one"),
  phone: z.string().describe("Contact phone; only one the owner gave, else the current one"),
  address: z.string().describe("Postal address or city; only one the owner gave, else the current one"),
  website: z.string().describe("The brand's own website; only one the owner gave, else the current one"),
  font: z.enum(BRAND_SITE_FONTS),
  columns: z.number().int().describe("Products per row on wide screens: 2, 3 or 4"),
  image_shape: z.enum(BRAND_SITE_IMAGE_SHAPES),
  show_prices: z.boolean(),
  show_nav: z.boolean().describe("Links to each collection at the top of the page"),
  background: z.string().describe("Page background, #rrggbb"),
  surface: z.string().describe("Behind product pictures and in panels, #rrggbb, a little different from the background"),
  text: z.string().describe("Text colour, #rrggbb, readable on background and surface"),
  accent: z.string().describe("Buttons and links, #rrggbb"),
  accent_text: z.string().describe("Text on buttons, #rrggbb, readable on the accent"),
  collection_order: z.array(z.number().int()).describe("Every collection number, in the order to show them"),
  hidden_collections: z.array(z.number().int()).describe("Collection numbers to leave off the page"),
  reply: z.string().describe("One or two short sentences to the owner: what you changed, or why you couldn't"),
});
export type AiBrandSiteOutput = z.infer<typeof aiBrandSiteOutputSchema>;

/** The website settings the AI chose. Collections are numbers into the request's list (1-based). */
export type BrandSiteDraft = Omit<BrandSiteConfig, "version" | "collectionOrder" | "hiddenCollections"> & {
  collectionOrder: number[];
  hiddenCollections: number[];
};

export interface AiBrandSiteResponse {
  draft: BrandSiteDraft;
  reply: string;
  /** Requests left this month; null where usage isn't metered (local development). */
  remaining: number | null;
}

/* ---------------------------------------------------------------- answer → settings */

const asHex = (value: string, fallback: string) => (/^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim().toLowerCase() : fallback);
const clip = (value: string, max: number) => value.trim().slice(0, max);
const squash = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
const digits = (value: string) => value.replace(/\D/g, "");

/** Everything the owner typed in this conversation: the only source contact details may come from. */
function ownerWords(request: AiBrandSiteRequest): string {
  return squash([...request.history.filter((m) => m.role === "owner").map((m) => m.text), request.prompt].join("\n"));
}

type ContactField = "email" | "phone" | "address" | "website" | "buttonUrl";

/**
 * A contact detail or link from the AI is used only when it's unchanged, removed,
 * or the owner typed it. Otherwise the current value stays (the AI can't invent an
 * email or a web address that would send visitors somewhere wrong).
 */
function guardContact(field: ContactField, proposed: string, current: string, words: string): { value: string; invented: boolean } {
  const clean =
    field === "email" ? safeEmail(proposed) : field === "phone" ? safePhone(proposed) : field === "address" ? clip(proposed, BRAND_SITE_LIMITS.address) : safeUrl(proposed);
  if (proposed.trim() === "") return { value: "", invented: false };
  if (!clean) return { value: current, invented: true }; // not a usable email, phone or web address
  if (clean === current) return { value: current, invented: false };

  let typed: boolean;
  if (field === "phone") {
    const d = digits(clean);
    typed = d.length >= 5 && digits(words).includes(d);
  } else if (field === "website" || field === "buttonUrl") {
    const bare = squash(clean.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, ""));
    typed = words.includes(bare);
  } else {
    typed = words.includes(squash(clean));
  }
  return typed ? { value: clean, invented: false } : { value: current, invented: true };
}

function numbers(values: readonly number[], count: number): number[] {
  const seen = new Set<number>();
  return values.filter((n) => Number.isInteger(n) && n >= 1 && n <= count && !seen.has(n) && seen.add(n));
}

/**
 * Turns the model's answer into safe settings: lengths clipped, contact details
 * only from the owner's own words, every collection placed exactly once, never
 * every collection hidden, and text always readable on its background.
 */
export function sanitizeBrandSiteDraft(output: AiBrandSiteOutput, request: AiBrandSiteRequest): { draft: BrandSiteDraft; inventedContact: boolean } {
  const { current } = request;
  const count = request.collections.length;
  const words = ownerWords(request);

  const contact = {
    email: guardContact("email", output.email, current.email, words),
    phone: guardContact("phone", output.phone, current.phone, words),
    address: guardContact("address", output.address, current.address, words),
    website: guardContact("website", output.website, current.website, words),
    buttonUrl: guardContact("buttonUrl", output.button_url, current.buttonUrl, words),
  };

  const background = asHex(output.background, current.theme.background);
  const surface = asHex(output.surface, current.theme.surface);
  const accent = asHex(output.accent, current.theme.accent);
  let text = readableOn(asHex(output.text, current.theme.text), background);
  if (contrastRatio(text, surface) < 4.5) text = readableOn(text, surface);

  const order = numbers(output.collection_order, count);
  for (let n = 1; n <= count; n += 1) if (!order.includes(n)) order.push(n);
  let hidden = numbers(output.hidden_collections, count);
  if (count > 0 && hidden.length >= count) hidden = []; // a website with nothing on it is never what was meant

  const draft: BrandSiteDraft = {
    heading: clip(output.heading, BRAND_SITE_LIMITS.heading),
    intro: clip(output.intro, BRAND_SITE_LIMITS.intro),
    heroAlign: output.hero_align,
    buttonLabel: clip(output.button_label, BRAND_SITE_LIMITS.buttonLabel),
    buttonUrl: contact.buttonUrl.value,
    aboutHeading: clip(output.about_heading, BRAND_SITE_LIMITS.aboutHeading),
    aboutText: clip(output.about_text, BRAND_SITE_LIMITS.aboutText),
    email: contact.email.value,
    phone: contact.phone.value,
    address: contact.address.value,
    website: contact.website.value,
    font: output.font,
    columns: output.columns === 2 || output.columns === 3 ? output.columns : 4,
    imageShape: output.image_shape,
    showPrices: output.show_prices,
    showNav: output.show_nav,
    theme: { background, surface, text, accent, accentText: readableOn(asHex(output.accent_text, "#ffffff"), accent) },
    collectionOrder: order,
    hiddenCollections: hidden,
  };
  return { draft, inventedContact: Object.values(contact).some((c) => c.invented) };
}
