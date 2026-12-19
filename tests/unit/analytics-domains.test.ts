import { describe, expect, it } from "vitest";

import { isBot, periodStart, summarize, trackEventSchema, type ProductStatRow } from "@/lib/analytics/events";
import { niceScale } from "@/components/brands/analytics/trend-chart";
import { parseBrandKit } from "@/lib/catalog/snapshot";
import { customDomainPath, dnsRecordName, isAppHost, normalizeDomain } from "@/lib/domains";
import { qrTargetUrl } from "@/lib/share/qr-target";

const NOW = new Date("2026-12-19T15:00:00Z");
const row = (day: string, source: ProductStatRow["source"], productId: string, views: number, interactions = 0, arStarts = 0): ProductStatRow => ({
  productId,
  productSlug: productId,
  day,
  source,
  views,
  interactions,
  arStarts,
});

describe("analytics summary", () => {
  it("fills every day of the period, oldest first, and ignores rows outside it", () => {
    const summary = summarize(
      [row("2026-12-19", "qr", "tap", 5, 2, 1), row("2026-12-17", "link", "tap", 3), row("2026-12-01", "link", "tap", 100)],
      7,
      NOW,
    );
    expect(summary.daily.map((d) => d.day)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"]);
    expect(summary.daily.at(-1)).toEqual({ day: "2026-12-19", views: 5, interactions: 2, arStarts: 1 });
    expect(summary.daily[0]).toEqual({ day: "2026-12-13", views: 0, interactions: 0, arStarts: 0 });
    expect(summary.totals).toEqual({ views: 8, interactions: 2, arStarts: 1 });
    expect(summary.arRate).toBeCloseTo(1 / 8);
  });

  it("ranks sources and products by views", () => {
    const summary = summarize(
      [row("2026-12-19", "qr", "tap", 2, 0, 2), row("2026-12-19", "embed", "mixer", 9), row("2026-12-18", "qr", "mixer", 4)],
      30,
      NOW,
    );
    expect(summary.bySource.map((s) => [s.source, s.views])).toEqual([
      ["embed", 9],
      ["qr", 6],
    ]);
    expect(summary.byProduct.map((p) => [p.productId, p.views, p.arStarts])).toEqual([
      ["mixer", 13, 0],
      ["tap", 2, 2],
    ]);
  });

  it("has no AR rate without views, and never more than 100%", () => {
    expect(summarize([], 7, NOW).arRate).toBeNull();
    expect(summarize([row("2026-12-19", "button", "tap", 1, 0, 3)], 7, NOW).arRate).toBe(1);
  });

  it("starts periods at midnight UTC", () => {
    expect(periodStart(1, NOW)).toBe("2026-12-19");
    expect(periodStart(30, NOW)).toBe("2026-11-20");
    expect(periodStart(90, new Date("2026-03-01T00:30:00Z"))).toBe("2025-12-02");
  });

  it("accepts only well-formed events, and recognises bots", () => {
    expect(trackEventSchema.safeParse({ brand: "oak-co", product: "chair", kind: "view", source: "qr" }).success).toBe(true);
    expect(trackEventSchema.safeParse({ brand: "Oak Co", product: "chair", kind: "view", source: "qr" }).success).toBe(false);
    expect(trackEventSchema.safeParse({ brand: "oak-co", product: "chair", kind: "click", source: "qr" }).success).toBe(false);
    expect(trackEventSchema.safeParse({ brand: "oak-co", product: "chair", kind: "view", source: "email" }).success).toBe(false);
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBot("facebookexternalhit/1.1")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1")).toBe(false);
  });

  it("uses clean axis steps", () => {
    expect(niceScale(0)).toEqual({ top: 4, step: 1 });
    expect(niceScale(7)).toEqual({ top: 8, step: 2 });
    expect(niceScale(130)).toEqual({ top: 150, step: 50 });
    expect(niceScale(1234)).toEqual({ top: 1500, step: 500 });
  });

  it("marks QR codes so scans can be told from clicks", () => {
    expect(qrTargetUrl("https://placioo.app/p/oak-co/chair")).toBe("https://placioo.app/p/oak-co/chair?ar=1&src=qr");
  });
});

describe("custom domains", () => {
  it("cleans what people type and refuses what can't be a brand's domain", () => {
    expect(normalizeDomain("https://AR.Example.com/shop?x=1")).toEqual({ domain: "ar.example.com" });
    expect(normalizeDomain("ar.example.com.")).toEqual({ domain: "ar.example.com" });
    expect(normalizeDomain("3d.example.co.uk:443")).toEqual({ domain: "3d.example.co.uk" });
    for (const bad of ["", "localhost", "example", "192.168.1.1", "ar_example.com", "-ar.example.com", "shop.vercel.app", "x.supabase.co"]) {
      expect(normalizeDomain(bad)).toHaveProperty("error");
    }
    expect(normalizeDomain("studio.placioo.app", "studio.placioo.app")).toHaveProperty("error");
    expect(normalizeDomain("brand.studio.placioo.app", "studio.placioo.app")).toHaveProperty("error");
  });

  it("names the DNS record", () => {
    expect(dnsRecordName("example.com")).toBe("@");
    expect(dnsRecordName("ar.example.com")).toBe("ar");
    expect(dnsRecordName("3d.shop.example.com")).toBe("3d.shop");
  });

  it("maps a brand domain's paths to the brand's pages, and leaves the rest alone", () => {
    expect(customDomainPath("oak-co", "/")).toBe("/p/oak-co");
    expect(customDomainPath("oak-co", "/chair")).toBe("/p/oak-co/chair");
    expect(customDomainPath("oak-co", "/chair/")).toBe("/p/oak-co/chair");
    expect(customDomainPath("oak-co", "/collections/living")).toBe("/p/oak-co/collections/living");
    expect(customDomainPath("oak-co", "/login")).toBe("/p/oak-co/login"); // the dashboard never shows on a brand's domain
    for (const same of ["/p/oak-co/chair", "/embed/oak-co/chair", "/kit/abc", "/api/track", "/_next/static/x.js", "/embed.js", "/favicon.ico"]) {
      expect(customDomainPath("oak-co", same)).toBeNull();
    }
  });

  it("tells the app's own hosts from brand domains", () => {
    const app = ["studio.placioo.app"];
    for (const host of ["localhost:3123", "127.0.0.1:3000", "[::1]:3000", "studio.placioo.app", "www.studio.placioo.app", "placioo-git-main.vercel.app", null]) {
      expect(isAppHost(host, app)).toBe(true);
    }
    expect(isAppHost("ar.oakandco.com", app)).toBe(false);
    expect(isAppHost("AR.OAKANDCO.COM:443", app)).toBe(false);
  });

  it("shows the brand's domain on the delivery page when it has one", () => {
    const kit = parseBrandKit({ brand: { slug: "oak-co", name: "Oak & Co", domain: "ar.oakandco.com" }, collections: [] });
    expect(kit?.domain).toBe("ar.oakandco.com");
    expect(parseBrandKit({ brand: { slug: "oak-co", name: "Oak & Co", domain: "<script>" }, collections: [] })?.domain).toBeNull();
  });
});
