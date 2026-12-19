import { describe, expect, it } from "vitest";

import { DEFAULT_AR_CONFIG } from "@/lib/ar/schema";
import { createDefaultCatalogConfig, legacyBrandingPaths, parseCatalogConfig } from "@/lib/catalog/schema";
import { RESERVED_SLUGS, suggestSiteSlug, validateSiteSlug } from "@/lib/catalog/slug";
import {
  buildSnapshot,
  findSharedProduct,
  orderCatalogue,
  parseSnapshot,
  selectSharedProducts,
  type ProductPublication,
} from "@/lib/catalog/snapshot";
import { cameraToOrbit, viewerLookFrom } from "@/lib/catalog/viewer-look";
import { createDefaultConfig } from "@/lib/editor/schema";
import { metadataToSpecs, sanitizeMetadata, specsToMetadata } from "@/lib/schemas/product";
import type { Product } from "@/types/domain";

describe("sharing settings", () => {
  it("gives every field a default and never throws", () => {
    for (const junk of [null, undefined, 3, "x", [], {}]) {
      const config = parseCatalogConfig(junk);
      expect(config.version).toBe(2);
      expect(config.catalogue.enabled).toBe(false);
      expect(config.arLabel).toBe("View in your room");
      expect(config.hiddenProducts).toEqual([]);
    }
  });

  it("opens an old website-builder draft: keeps hidden products, starts the catalogue off", () => {
    const old = { version: 1, template: "luxury", hiddenProducts: ["x"], branding: { logoPath: "u/p/branding/logo-1.png", faviconPath: null } };
    const config = parseCatalogConfig(old);
    expect(config.hiddenProducts).toEqual(["x"]);
    expect(config.catalogue.enabled).toBe(false);
    expect(legacyBrandingPaths(old)).toEqual(["u/p/branding/logo-1.png"]);
    expect(legacyBrandingPaths(config)).toEqual([]);
  });

  it("repairs bad fields while keeping good siblings", () => {
    const config = parseCatalogConfig({
      catalogue: { enabled: true, heading: "Taps", layout: "carousel", columns: 7, theme: { accent: "red", background: "#101010" } },
      arLabel: "",
    });
    expect(config.catalogue).toMatchObject({ enabled: true, heading: "Taps", layout: "grid", columns: 3 });
    expect(config.catalogue.theme.background).toBe("#101010");
    expect(config.catalogue.theme.accent).toBe("#18181b");
    expect(config.arLabel).toBe("View in your room");
  });

  it("round-trips through JSON", () => {
    const config = createDefaultCatalogConfig();
    config.catalogue = { ...config.catalogue, enabled: true, heading: "Kitchen taps", layout: "list", columns: 2 };
    expect(parseCatalogConfig(JSON.parse(JSON.stringify(config)))).toEqual(config);
  });
});

describe("site slugs", () => {
  it("accepts good addresses and explains bad ones", () => {
    expect(validateSiteSlug("furniture-collection")).toBeNull();
    expect(validateSiteSlug("ab")).toContain("at least");
    expect(validateSiteSlug("a".repeat(41))).toContain("at most");
    expect(validateSiteSlug("Has Spaces")).toContain("lowercase");
    expect(validateSiteSlug("double--hyphen")).toContain("lowercase");
    expect(validateSiteSlug("-leading")).toContain("lowercase");
  });

  it("reserves the platform's own routes", () => {
    for (const word of ["admin", "api", "store", "login", "studio"]) {
      expect(RESERVED_SLUGS).toContain(word);
      expect(validateSiteSlug(word)).toContain("reserved");
    }
  });

  it("suggests a usable address from any name", () => {
    expect(suggestSiteSlug("Furniture Collection")).toBe("furniture-collection");
    expect(validateSiteSlug(suggestSiteSlug("API"))).toBeNull();
    expect(validateSiteSlug(suggestSiteSlug("!!!"))).toBeNull();
    expect(validateSiteSlug(suggestSiteSlug("x"))).toBeNull();
  });
});

describe("viewer look", () => {
  it("converts a camera to model-viewer's orbit", () => {
    // Straight ahead on +Z, level with the target.
    const front = cameraToOrbit([0, 1, 3], [0, 1, 0]);
    expect(front.orbit).toBe("0deg 90deg 3m");
    expect(front.target).toBe("0m 1m 0m");
    // From +X: azimuth 90°.
    expect(cameraToOrbit([2, 0, 0], [0, 0, 0]).orbit).toBe("90deg 90deg 2m");
    // From directly above: polar angle ~0°.
    expect(cameraToOrbit([0, 5, 0.0001], [0, 0, 0]).orbit.split(" ")[1]).toBe("0deg");
  });

  it("maps the saved editor look to what a public viewer can reproduce", () => {
    const config = createDefaultConfig();
    config.render = { exposure: 1.4, toneMapping: "aces" };
    config.environment = { preset: "city", intensity: 1, rotation: 0 };
    config.shadows = { enabled: true, opacity: 0.6, blur: 4 };
    config.background = { mode: "color", color: "#112233" };
    config.camera = { fov: 30, position: [0, 0, 2], target: [0, 0, 0] };

    const look = viewerLookFrom(config);
    expect(look.exposure).toBeCloseTo(1.4, 2);
    expect(look.toneMapping).toBe("aces");
    expect(look.environmentUrl).toMatch(/^https:\/\/.+\.hdr$/);
    expect(look.shadowIntensity).toBe(0.6);
    expect(look.shadowSoftness).toBe(0.5);
    expect(look.background).toBe("#112233");
    expect(look.camera).toMatchObject({ orbit: "0deg 90deg 2m", fov: 30 });
  });

  it("uses safe fallbacks: neutral environment, no camera, no shadow, transparent", () => {
    const config = createDefaultConfig();
    config.environment.preset = "neutral";
    config.shadows.enabled = false;
    config.background.mode = "transparent";
    config.render.toneMapping = "none";
    const look = viewerLookFrom(config);
    expect(look.environmentUrl).toBeNull();
    expect(look.shadowIntensity).toBe(0);
    expect(look.background).toBeNull();
    expect(look.toneMapping).toBe("neutral");
    expect(look.camera).toBeNull();
  });

  it("keeps exposure sane even for extreme environment brightness", () => {
    const config = createDefaultConfig();
    config.render.exposure = 4;
    config.environment.intensity = 5;
    expect(viewerLookFrom(config).exposure).toBeLessThanOrEqual(3);
    config.render.exposure = 0.1;
    config.environment.intensity = 0;
    expect(viewerLookFrom(config).exposure).toBeGreaterThanOrEqual(0.3);
  });
});

describe("custom specifications", () => {
  it("turns form rows into stored metadata, dropping blanks and duplicates", () => {
    expect(
      specsToMetadata([
        { label: " Material ", value: " Oak " },
        { label: "", value: "" },
        { label: "Material", value: "Pine" }, // duplicate name: first wins
        { label: "Weight", value: "4.5 kg" },
      ]),
    ).toEqual({ Material: "Oak", Weight: "4.5 kg" });
  });

  it("round-trips and sanitises whatever the database holds", () => {
    expect(metadataToSpecs({ A: "1" })).toEqual([{ label: "A", value: "1" }]);
    expect(sanitizeMetadata({ Colour: "Red", Size: 42, nested: { a: 1 }, "": "x", list: ["a"] })).toEqual({ Colour: "Red", Size: "42" });
    for (const junk of [null, undefined, 3, "x", []]) expect(sanitizeMetadata(junk)).toEqual({});
    expect(Object.keys(sanitizeMetadata(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, "v"]))))).toHaveLength(12);
  });
});

// --- snapshot -----------------------------------------------------------------

const USER_ID = "11111111-2222-3333-4444-555555555555";
const PROJECT_ID = "99999999-8888-7777-6666-555555555555";

function product(id: string, overrides: Partial<Product> = {}): Product {
  return {
    id,
    projectId: PROJECT_ID,
    categoryId: null,
    name: `Product ${id}`,
    slug: `product-${id}`,
    description: "A fine product",
    price: 99,
    currency: "USD",
    status: "active",
    arEnabled: true,
    metadata: { Material: "Oak" },
    thumbnailUrl: `https://private.example/${USER_ID}/thumb.webp`,
    model: {
      id: `asset-${id}`, productId: id, projectId: PROJECT_ID, format: "glb", fileName: "m.glb", fileSize: 1000,
      stats: { triangles: 1234, vertices: 1, meshes: 1, materials: 1, textures: 0, animations: 0, maxTextureSize: null, size: [1, 1, 1], extensionsUsed: [] },
      issues: [], ar: null, createdAt: "2026-01-01T00:00:00Z",
    },
    imageCount: 0,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function publication(id: string): ProductPublication {
  return {
    modelUrl: `https://cdn.example/public/${id}/model.glb`,
    modelBytes: 5000,
    posterUrl: `https://cdn.example/public/${id}/poster.webp`,
    usdzUrl: `https://cdn.example/public/${id}/model.usdz`,
    ar: DEFAULT_AR_CONFIG,
    viewer: viewerLookFrom(createDefaultConfig()),
  };
}

describe("publishing a snapshot", () => {
  function build(config = createDefaultCatalogConfig(), products: Product[] = []) {
    return buildSnapshot({
      slug: "oak-co",
      projectName: "Furniture Collection",
      brand: { slug: "oak-and-co", name: "Oak & Co" },
      config,
      products,
      publications: new Map(products.map((p) => [p.id, publication(p.id)])),
      publishedAt: "2026-02-02T00:00:00Z",
    });
  }

  it("shares every Active product that has a model, except the ones switched off", () => {
    const products = [
      product("a"),
      product("b", { status: "draft" }),
      product("c", { status: "archived" }),
      product("d", { model: null }),
      product("e"),
      product("f"),
    ];
    expect(selectSharedProducts(products, ["f", "missing"]).map((p) => p.id)).toEqual(["a", "e"]);
    expect(selectSharedProducts(products).map((p) => p.id)).toEqual(["a", "e", "f"]);

    const config = createDefaultCatalogConfig();
    config.hiddenProducts = ["f"];
    expect(build(config, products).products.map((p) => p.id)).toEqual(["a", "e"]);
  });

  it("has no catalogue until the owner turns one on, then lists products in their order", () => {
    const products = [product("a"), product("b"), product("c")];
    expect(build(createDefaultCatalogConfig(), products).catalogue).toBeNull();

    const config = createDefaultCatalogConfig();
    config.catalogue = { ...config.catalogue, enabled: true, heading: "Our taps", productOrder: ["c", "missing", "a", "c"] };
    const snapshot = build(config, products);
    // The owner's order first (duplicates and unknown ids dropped), then any product not placed yet.
    expect(snapshot.catalogue).toMatchObject({ heading: "Our taps", productIds: ["c", "a", "b"] });
    expect(snapshot.catalogue).not.toHaveProperty("enabled");
    expect(orderCatalogue(["a", "b"], [])).toEqual(["a", "b"]);
  });

  it("carries the public model, the iPhone file, price and the AR label", () => {
    const config = createDefaultCatalogConfig();
    config.arLabel = "See it in AR";
    const snapshot = build(config, [product("a"), product("b", { arEnabled: false })]);
    expect(snapshot.site).toMatchObject({ slug: "oak-co", name: "Furniture Collection", arLabel: "See it in AR" });
    expect(snapshot.products[0]).toMatchObject({
      price: 99,
      model: { url: "https://cdn.example/public/a/model.glb", sizeBytes: 5000 },
      usdzUrl: "https://cdn.example/public/a/model.usdz",
      ar: { scale: "fixed", placement: "floor" },
    });
    expect(snapshot.products[1].ar).toBeNull();
    expect(findSharedProduct(snapshot, "product-b")?.id).toBe("b");
  });

  it("never leaks private data into the public snapshot", () => {
    const json = JSON.stringify(build(createDefaultCatalogConfig(), [product("a")]));
    expect(json).not.toContain(USER_ID);
    expect(json).not.toContain("private.example");
    expect(json).not.toContain(PROJECT_ID);
  });

  it("skips a product nothing was published for, rather than listing a broken one", () => {
    const snapshot = buildSnapshot({
      slug: "oak-co", projectName: "P", brand: { slug: "oak-and-co", name: "Oak & Co" }, config: createDefaultCatalogConfig(), products: [product("a"), product("b")],
      publications: new Map([["a", publication("a")]]), publishedAt: "2026-02-02T00:00:00Z",
    });
    expect(snapshot.products.map((p) => p.id)).toEqual(["a"]);
  });
});

describe("reading a public snapshot back", () => {
  const config = createDefaultCatalogConfig();
  config.catalogue.enabled = true;
  const good = buildSnapshot({
    slug: "oak-co", projectName: "P", brand: { slug: "oak-and-co", name: "Oak & Co" }, config, products: [product("a")],
    publications: new Map([["a", publication("a")]]), publishedAt: "2026-02-02T00:00:00Z",
  });

  it("round-trips a valid snapshot exactly", () => {
    expect(parseSnapshot(JSON.parse(JSON.stringify(good)))).toEqual(good);
  });

  it("rejects anything that is not a snapshot, including old website-builder ones", () => {
    for (const junk of [null, undefined, 3, "x", [], {}, { version: 2 }, { version: 1, site: { slug: "x" } }]) {
      expect(parseSnapshot(junk)).toBeNull();
    }
  });

  it("drops unsafe URLs and malformed products instead of rendering them", () => {
    const hostile = JSON.parse(JSON.stringify(good));
    hostile.products[0].posterUrl = "http://insecure.example/p.webp";
    hostile.products[0].usdzUrl = "javascript:alert(1)";
    hostile.products.push({ id: "x", slug: "x", model: { url: "ftp://x/y.glb" } }, { id: "", slug: "" }, "garbage", null);
    hostile.catalogue.productIds.push("x", 7);

    const parsed = parseSnapshot(hostile)!;
    expect(parsed.products).toHaveLength(1);
    expect(parsed.products[0].posterUrl).toBeNull();
    expect(parsed.products[0].usdzUrl).toBeNull();
    expect(parsed.catalogue?.productIds).toEqual(["a"]);
  });
});
