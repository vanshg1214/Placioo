import { describe, expect, it } from "vitest";

import type { ShareSnapshot, SharedProduct } from "@/lib/catalog/snapshot";
import { arFallbackUrl, quickLookUrl, sceneViewerIntent } from "@/lib/share/ar-links";
import { toShareData } from "@/lib/share/share-data";
import { arButtonSnippet, arLinkSnippet, embedModelUrl, modelIframeSnippet } from "@/lib/share/snippets";

const ORIGIN = "https://placioo.app";

function shared(overrides: Partial<SharedProduct> = {}): SharedProduct {
  return {
    id: "p1",
    slug: "oak-chair",
    name: "Oak Chair",
    description: "",
    price: null,
    currency: "USD",
    posterUrl: "https://cdn.example/poster.webp",
    model: { url: "https://cdn.example/v1/p1/model.glb", sizeBytes: 1000 },
    usdzUrl: "https://cdn.example/v1/p1/model.usdz",
    ar: { modes: "scene-viewer quick-look", scale: "fixed", placement: "floor" },
    viewer: {} as SharedProduct["viewer"],
    ...overrides,
  };
}

function snapshot(product: SharedProduct): ShareSnapshot {
  return {
    version: 2,
    site: { slug: "chairs", name: "Chairs", publishedAt: "2026-12-15T00:00:00Z", arLabel: "See it in your room", brand: { slug: "oak-co", name: "Oak & Co" } },
    catalogue: null,
    products: [product],
  };
}

describe("AR links that open the phone's AR app directly", () => {
  it("lets visitors resize only when the owner chose Resizable", () => {
    expect(quickLookUrl("https://x/m.usdz", "fixed")).toBe("https://x/m.usdz#allowsContentScaling=0");
    expect(quickLookUrl("https://x/m.usdz", "auto")).toBe("https://x/m.usdz");
  });

  it("marks the fallback page so it knows the visitor came to start AR", () => {
    expect(arFallbackUrl("https://placioo.app/p/a/b")).toBe("https://placioo.app/p/a/b?ar=1");
    // Wall products may stand on walls in Scene Viewer; resizable products may be pinched.
    const wall = sceneViewerIntent({ glbUrl: "https://cdn.example/m.glb", title: "Mirror", fallbackUrl: "https://placioo.app/p/a/m", scale: "auto", placement: "wall" });
    expect(wall).toContain("enable_vertical_placement=true");
    expect(wall).not.toContain("resizable=false");
  });
});

describe("the data an AR button on another website reads", () => {
  it("has the page, embed, QR, label and both AR links", () => {
    const data = toShareData(snapshot(shared()), shared(), ORIGIN);
    expect(data).toMatchObject({
      name: "Oak Chair",
      pageUrl: "https://placioo.app/p/oak-co/oak-chair",
      embedUrl: "https://placioo.app/embed/oak-co/oak-chair",
      qrUrl: "https://placioo.app/api/share/oak-co/oak-chair/qr",
      label: "See it in your room",
    });
    // Android opens Google Scene Viewer through ARCore: real size, the product page if ARCore is missing.
    const android = data.ar?.androidUrl ?? "";
    expect(android.startsWith("intent://arvr.google.com/scene-viewer/1.2?mode=ar_only")).toBe(true);
    expect(android).toContain("resizable=false");
    expect(android).not.toContain("enable_vertical_placement");
    expect(android).toContain(`file=${encodeURIComponent("https://cdn.example/v1/p1/model.glb")}`);
    expect(android).toContain("package=com.google.ar.core;"); // not the Google app, which crashes
    expect(android).toContain(`S.browser_fallback_url=${encodeURIComponent("https://placioo.app/p/oak-co/oak-chair")};end;`);
    expect(data.ar?.iosUrl).toBe("https://cdn.example/v1/p1/model.usdz#allowsContentScaling=0");
  });

  it("has no AR links when AR is off, and no iPhone link without an iPhone file", () => {
    expect(toShareData(snapshot(shared({ ar: null })), shared({ ar: null }), ORIGIN).ar).toBeNull();
    expect(toShareData(snapshot(shared({ usdzUrl: null })), shared({ usdzUrl: null }), ORIGIN).ar?.iosUrl).toBeNull();
  });
});

describe("embed codes", () => {
  const options = { height: 480, ar: true, rotate: false, transparent: false };

  it("gives a plain iframe with the chosen options in its address", () => {
    expect(embedModelUrl(ORIGIN, "oak-co", "oak-chair", options)).toBe("https://placioo.app/embed/oak-co/oak-chair");
    expect(embedModelUrl(ORIGIN, "oak-co", "oak-chair", { ...options, ar: false, rotate: true, transparent: true })).toBe(
      "https://placioo.app/embed/oak-co/oak-chair?ar=0&rotate=1&bg=transparent",
    );
    const code = modelIframeSnippet(ORIGIN, "oak-co", "oak-chair", "Oak Chair", options);
    expect(code).toContain('<iframe src="https://placioo.app/embed/oak-co/oak-chair"');
    expect(code).toContain("height:480px");
    expect(code).toContain('allow="xr-spatial-tracking; fullscreen"');
  });

  it("keeps the height sensible and escapes product names", () => {
    expect(modelIframeSnippet(ORIGIN, "a-b", "c", "x", { ...options, height: 5 })).toContain("height:200px");
    expect(modelIframeSnippet(ORIGIN, "a-b", "c", "x", { ...options, height: 99999 })).toContain("height:1200px");
    const code = modelIframeSnippet(ORIGIN, "a-b", "c", 'Chair "Deluxe" <b>', options);
    expect(code).toContain('title="Chair &quot;Deluxe&quot; &lt;b&gt; in 3D"');
    expect(code).not.toContain("<b>");
  });

  it("gives the AR button with only the options that differ from the defaults", () => {
    const code = arButtonSnippet(ORIGIN, "oak-co", "oak-chair", { label: "View in your room", color: "#18181b", textColor: "#ffffff", shape: "pill" });
    expect(code).toBe(
      '<div data-placioo-ar="oak-co/oak-chair" data-label="View in your room" data-color="#18181b" data-text-color="#ffffff"></div>\n' +
        '<script src="https://placioo.app/embed.js" async></script>',
    );
    const custom = arButtonSnippet(ORIGIN, "oak-co", "oak-chair", { label: '"><script>', color: "red", textColor: "#000000", shape: "square" });
    expect(custom).not.toContain('"><script>');
    expect(custom).not.toContain("data-color"); // not a hex colour: left out
    expect(custom).toContain('data-shape="square"');
  });

  it("offers a no-script link that opens the product page ready for AR", () => {
    const code = arLinkSnippet(ORIGIN, "oak-co", "oak-chair", { label: "View", color: "#ff0000", textColor: "#ffffff", shape: "rounded" });
    expect(code).toContain('href="https://placioo.app/p/oak-co/oak-chair?ar=1"');
    expect(code).toContain("border-radius:10px");
    expect(code).toContain("background:#ff0000");
  });
});

describe("collection widget code", () => {
  it("puts only non-default options in the address", async () => {
    const { embedCollectionUrl, DEFAULT_COLLECTION_WIDGET } = await import("@/lib/share/snippets");
    expect(embedCollectionUrl(ORIGIN, "oak-co", "chairs", DEFAULT_COLLECTION_WIDGET)).toBe("https://placioo.app/embed/oak-co/collections/chairs");
    expect(embedCollectionUrl(ORIGIN, "oak-co", "chairs", { columns: 4, showPrices: false, transparent: true })).toBe(
      "https://placioo.app/embed/oak-co/collections/chairs?cols=4&price=0&bg=transparent",
    );
  });

  it("is one element plus the script, or a plain iframe for sites without scripts", async () => {
    const { collectionWidgetSnippet, collectionIframeSnippet } = await import("@/lib/share/snippets");
    const widget = collectionWidgetSnippet(ORIGIN, "oak-co", "chairs", { columns: 2, showPrices: false, transparent: false });
    expect(widget).toBe(
      '<div data-placioo-collection="oak-co/chairs" data-columns="2" data-prices="false"></div>\n<script src="https://placioo.app/embed.js" async></script>',
    );
    const iframe = collectionIframeSnippet(ORIGIN, "oak-co", "chairs", 'Chairs "Classic" <b>', { columns: 3, showPrices: true, transparent: false });
    expect(iframe).toContain('src="https://placioo.app/embed/oak-co/collections/chairs"');
    expect(iframe).toContain('title="Chairs &quot;Classic&quot; &lt;b&gt; in 3D"');
    expect(iframe).toContain("height:900px");
  });
});
