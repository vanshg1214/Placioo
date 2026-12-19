import { countEvent, todayUtc, trackEventSchema } from "@/lib/analytics/events";
import type { AnalyticsRepository, PublishRepository } from "../types";
import { findOwnedBrand } from "./guards";
import { createLocalPublish } from "./publish";
import { readDb, updateDb } from "./store";

/** Local development: totals live in this browser, next to the rest of the data. */
export function createLocalAnalytics(publish: PublishRepository = createLocalPublish()): AnalyticsRepository {
  return {
    async record(raw) {
      const parsed = trackEventSchema.safeParse(raw);
      if (!parsed.success) return;
      const event = parsed.data;
      // Only live products count, exactly like the database.
      const site = await publish.getBrandSite(event.brand);
      const product = site?.collections.flatMap((c) => c.products).find((p) => p.slug === event.product);
      if (!product) return;
      updateDb((db) => {
        const brandId = db.brands.find((b) => b.slug === event.brand)?.id;
        if (!brandId) return;
        const day = todayUtc();
        let row = db.stats.find((r) => r.brandId === brandId && r.productId === product.id && r.day === day && r.source === event.source);
        if (!row) {
          row = { brandId, productId: product.id, productSlug: event.product, day, source: event.source, views: 0, interactions: 0, arStarts: 0 };
          db.stats.push(row);
        }
        row.productSlug = event.product;
        countEvent(row, event.kind);
      });
    },

    async brandStats(brandId, fromDay) {
      const db = readDb();
      findOwnedBrand(db, brandId);
      return db.stats
        .filter((r) => r.brandId === brandId && r.day >= fromDay)
        .map((r) => ({ productId: r.productId, productSlug: r.productSlug, day: r.day, source: r.source, views: r.views, interactions: r.interactions, arStarts: r.arStarts }));
    },
  };
}
