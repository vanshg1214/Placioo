/**
 * Product analytics: how often each live product is seen, turned in 3D and
 * placed in AR, and where visitors came from. Only daily totals are kept, per
 * product and source: no cookies, no visitor IDs, no IP addresses.
 */

import { z } from "zod";

export const TRACK_KINDS = ["view", "interact", "ar"] as const;
export type TrackKind = (typeof TRACK_KINDS)[number];

/** Where the visitor saw the product. */
export const TRACK_SOURCES = ["link", "qr", "embed", "widget", "button"] as const;
export type TrackSource = (typeof TRACK_SOURCES)[number];

export const SOURCE_LABELS: Record<TrackSource, string> = {
  link: "Links and websites",
  qr: "QR codes",
  embed: "3D viewer on other websites",
  widget: "Collection widget",
  button: "AR button on other websites",
};

const address = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const trackEventSchema = z.object({
  brand: address.max(40),
  product: address,
  kind: z.enum(TRACK_KINDS),
  source: z.enum(TRACK_SOURCES),
});

export type TrackEvent = z.infer<typeof trackEventSchema>;

/** Crawlers, link previews and uptime checks: not people. */
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|skype|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python-requests|axios|node-fetch|go-http/i;

export function isBot(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT.test(userAgent);
}

/** One product's totals for one day and source, as stored. */
export interface ProductStatRow {
  productId: string;
  productSlug: string;
  /** YYYY-MM-DD, UTC. */
  day: string;
  source: TrackSource;
  views: number;
  interactions: number;
  arStarts: number;
}

export interface Totals {
  views: number;
  interactions: number;
  arStarts: number;
}

export interface StatsSummary {
  totals: Totals;
  /** AR starts per view, 0–1, or null without views. */
  arRate: number | null;
  /** Every day of the period, oldest first, including days without visits. */
  daily: Array<Totals & { day: string }>;
  /** Sources with any activity, most views first. */
  bySource: Array<Totals & { source: TrackSource }>;
  /** Products with any activity, most views first. */
  byProduct: Array<Totals & { productId: string; productSlug: string }>;
}

export const todayUtc = (now = new Date()) => now.toISOString().slice(0, 10);

/** The first day of a period of `days` days ending today (UTC). */
export function periodStart(days: number, now = new Date()): string {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)));
  return todayUtc(start);
}

const empty = (): Totals => ({ views: 0, interactions: 0, arStarts: 0 });
const add = (into: Totals, row: Totals) => {
  into.views += row.views;
  into.interactions += row.interactions;
  into.arStarts += row.arStarts;
};
const byViews = (a: Totals, b: Totals) => b.views - a.views || b.arStarts - a.arStarts || b.interactions - a.interactions;

/** Totals for the last `days` days (UTC), ending today. Rows outside the period are ignored. */
export function summarize(rows: readonly ProductStatRow[], days: number, now = new Date()): StatsSummary {
  const from = periodStart(days, now);
  const to = todayUtc(now);
  const daily = new Map<string, Totals>();
  for (let i = 0; i < days; i++) daily.set(periodStart(days - i, now), empty());

  const totals = empty();
  const sources = new Map<TrackSource, Totals>();
  const products = new Map<string, Totals & { productId: string; productSlug: string }>();

  for (const row of rows) {
    if (row.day < from || row.day > to) continue;
    add(totals, row);
    add(daily.get(row.day)!, row);
    if (!sources.has(row.source)) sources.set(row.source, empty());
    add(sources.get(row.source)!, row);
    if (!products.has(row.productId)) products.set(row.productId, { ...empty(), productId: row.productId, productSlug: row.productSlug });
    add(products.get(row.productId)!, row);
  }

  return {
    totals,
    arRate: totals.views > 0 ? Math.min(1, totals.arStarts / totals.views) : null,
    daily: [...daily].map(([day, t]) => ({ day, ...t })),
    bySource: [...sources].map(([source, t]) => ({ source, ...t })).toSorted(byViews),
    byProduct: [...products.values()].toSorted(byViews),
  };
}

/** Adds one event to a row's counts (the local backend; the database does the same in SQL). */
export function countEvent(row: Totals, kind: TrackKind): void {
  if (kind === "view") row.views++;
  else if (kind === "interact") row.interactions++;
  else row.arStarts++;
}
