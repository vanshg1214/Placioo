import { describe, expect, it } from "vitest";

import { slugify, uniqueSlug } from "@/lib/utils/slug";

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Furniture Collection")).toBe("furniture-collection");
  });

  it("strips accents and punctuation", () => {
    expect(slugify("Café  Décor!!")).toBe("cafe-decor");
  });

  it("expands ampersands", () => {
    expect(slugify("Home & Garden")).toBe("home-and-garden");
  });

  it("returns an empty string when nothing usable remains", () => {
    expect(slugify("¡¿!?")).toBe("");
  });

  it("caps length without leaving a trailing hyphen", () => {
    const slug = slugify(`${"a".repeat(59)} b`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("uniqueSlug", () => {
  it("returns the base when free", () => {
    expect(uniqueSlug("My Shop", new Set())).toBe("my-shop");
  });

  it("appends an incrementing suffix on collision", () => {
    const taken = new Set(["my-shop", "my-shop-2"]);
    expect(uniqueSlug("My Shop", taken)).toBe("my-shop-3");
  });

  it("falls back to 'project' for unusable names", () => {
    expect(uniqueSlug("???", new Set())).toBe("project");
    expect(uniqueSlug("???", new Set(["project"]))).toBe("project-2");
  });
});
