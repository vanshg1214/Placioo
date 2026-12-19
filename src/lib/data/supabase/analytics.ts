import { TRACK_SOURCES, trackEventSchema, type ProductStatRow, type TrackSource } from "@/lib/analytics/events";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type { AnalyticsRepository } from "../types";

interface StatRow {
  product_id: string;
  product_slug: string;
  day: string;
  source: string;
  views: number;
  interactions: number;
  ar_starts: number;
}

const isSource = (value: string): value is TrackSource => (TRACK_SOURCES as readonly string[]).includes(value);

export function createSupabaseAnalytics(): AnalyticsRepository {
  const supabase = getBrowserSupabase();
  return {
    async record(raw) {
      const parsed = trackEventSchema.safeParse(raw);
      if (!parsed.success) return;
      const { brand, product, kind, source } = parsed.data;
      // Counting must never break a page: failures are dropped.
      await supabase.rpc("record_product_event", { p_brand: brand, p_product: product, p_kind: kind, p_source: source }).then(
        () => undefined,
        () => undefined,
      );
    },

    async brandStats(brandId, fromDay) {
      // Row-level security returns only the signed-in owner's brands.
      const { data, error } = await supabase
        .from("product_stats")
        .select("product_id,product_slug,day,source,views,interactions,ar_starts")
        .eq("brand_id", brandId)
        .gte("day", fromDay)
        .order("day")
        .limit(20000)
        .returns<StatRow[]>();
      if (error) throw toAppError(error);
      return data.flatMap((row): ProductStatRow[] =>
        isSource(row.source)
          ? [
              {
                productId: row.product_id,
                productSlug: row.product_slug,
                day: row.day,
                source: row.source,
                views: row.views,
                interactions: row.interactions,
                arStarts: row.ar_starts,
              },
            ]
          : [],
      );
    },
  };
}
