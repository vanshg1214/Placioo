import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/lib/ai/catalogue";
import { sanitizeBrandSiteDraft, type AiBrandSiteOutput, type AiBrandSiteRequest } from "@/lib/ai/brand-site";
import { buildBrandSiteUserText } from "@/lib/ai/brand-site-prompt";
import { createDefaultBrandSite, orderCollections, parseBrandSiteConfig, safeEmail, safePhone, safeUrl } from "@/lib/brand-site/schema";
import { createLocalAuth } from "@/lib/data/local/auth";
import { createLocalBrands } from "@/lib/data/local/brands";
import { createLocalPublish } from "@/lib/data/local/publish";
import { readDb } from "@/lib/data/local/store";

/* ---------------------------------------------------------------- settings */

describe("brand website settings", () => {
  it("open with defaults when nothing (or nonsense) was saved", () => {
    expect(parseBrandSiteConfig(undefined)).toEqual(createDefaultBrandSite());
    const repaired = parseBrandSiteConfig({ heading: 5, columns: 7, font: "comic", theme: "red", collectionOrder: "x", showPrices: "yes" });
    expect(repaired).toMatchObject({ heading: "", columns: 4, font: "sans", showPrices: true, collectionOrder: [] });
    expect(repaired.theme.background).toBe("#ffffff");
  });

  it("keep only safe links and real contact details", () => {
    expect(safeUrl("oakandco.com/shop")).toBe("https://oakandco.com/shop");
    expect(safeUrl("http://oak.co")).toBe("http://oak.co");
    expect(safeUrl("javascript:alert(1)")).toBe("");
    expect(safeUrl("data:text/html,x")).toBe("");
    expect(safeUrl("localhost")).toBe("");
    expect(safeEmail("hello@oak.co")).toBe("hello@oak.co");
    expect(safeEmail("not an email")).toBe("");
    expect(safePhone("+44 20 7946 0000")).toBe("+44 20 7946 0000");
    expect(safePhone("call us")).toBe("");

    const parsed = parseBrandSiteConfig({ buttonUrl: "javascript:alert(1)", website: "oak.co", email: "x", phone: "+1 (555) 010-0000" });
    expect(parsed).toMatchObject({ buttonUrl: "", website: "https://oak.co", email: "", phone: "+1 (555) 010-0000" });
  });

  it("order collections as chosen, leave hidden ones off, and keep new ones at the end", () => {
    const items = ["taps", "sinks", "lighting", "outlet"].map((slug) => ({ slug }));
    const ordered = orderCollections(items, { collectionOrder: ["lighting", "taps"], hiddenCollections: ["outlet"] }, (c) => c.slug);
    expect(ordered.map((c) => c.slug)).toEqual(["lighting", "taps", "sinks"]);
  });
});

/* ---------------------------------------------------------------- the AI's answer */

const current = (() => {
  const { collectionOrder: _o, hiddenCollections: _h, version: _v, ...rest } = createDefaultBrandSite();
  void _o;
  void _h;
  void _v;
  return { ...rest, email: "sales@harbor.co" };
})();

function request(prompt: string, history: AiBrandSiteRequest["history"] = []): AiBrandSiteRequest {
  return {
    brandId: "11111111-2222-3333-4444-555555555555",
    prompt,
    brand: { name: "Harbor Kitchens", description: "Taps and sinks" },
    collections: [
      { name: "Bathroom", hidden: false, productCount: 2, products: [{ name: "Basin Mixer", price: 98, currency: "GBP" }] },
      { name: "Taps", hidden: false, productCount: 1, products: [{ name: "Kitchen Tap", price: null, currency: "GBP" }] },
      { name: "Outlet", hidden: true, productCount: 1, products: [] },
    ],
    history,
    current,
  };
}

const answer = (overrides: Partial<AiBrandSiteOutput> = {}): AiBrandSiteOutput => ({
  heading: "Kitchen and bathroom fittings",
  intro: "Taps and sinks, shown in 3D.",
  hero_align: "center",
  button_label: "",
  button_url: "",
  about_heading: "",
  about_text: "",
  email: "sales@harbor.co",
  phone: "",
  address: "",
  website: "",
  font: "serif",
  columns: 3,
  image_shape: "portrait",
  show_prices: true,
  show_nav: true,
  background: "#F6F1EA",
  surface: "#ECE4D8",
  text: "#2B2520",
  accent: "#3D5A4A",
  accent_text: "#FFFFFF",
  collection_order: [2, 1, 3],
  hidden_collections: [3],
  reply: "Warm serif look, taps first.",
  ...overrides,
});

describe("the website AI's answer", () => {
  it("becomes the website settings, with collections placed exactly once", () => {
    const { draft, inventedContact } = sanitizeBrandSiteDraft(answer({ collection_order: [2, 2, 9] }), request("Warm and classic, taps first"));
    expect(draft).toMatchObject({ heading: "Kitchen and bathroom fittings", font: "serif", columns: 3, imageShape: "portrait", heroAlign: "center" });
    expect(draft.collectionOrder).toEqual([2, 1, 3]); // duplicates and unknown numbers dropped, forgotten ones appended
    expect(draft.hiddenCollections).toEqual([3]);
    expect(draft.theme.background).toBe("#f6f1ea");
    expect(inventedContact).toBe(false);
  });

  it("never makes up contact details or links: only ones the owner typed are used", () => {
    const invented = sanitizeBrandSiteDraft(
      answer({ email: "info@harborkitchens.com", website: "harborkitchens.com", phone: "+44 1234 567890", button_url: "https://harbor.shop", button_label: "Shop" }),
      request("Add our contact details and a shop button"),
    );
    expect(invented.inventedContact).toBe(true);
    expect(invented.draft).toMatchObject({ email: "sales@harbor.co", website: "", phone: "", buttonUrl: "" }); // current values kept

    const typed = sanitizeBrandSiteDraft(
      answer({ email: "Hello@Harbor.co", website: "https://www.harbor.co", phone: "+44 1234 567 890", button_url: "https://harbor.co/shop" }),
      request("Phone is 01234 567890 — sorry, +44 1234 567890", [{ role: "owner", text: "our email is hello@harbor.co, site www.harbor.co, shop harbor.co/shop" }]),
    );
    expect(typed.inventedContact).toBe(false);
    expect(typed.draft).toMatchObject({ email: "Hello@Harbor.co", website: "https://www.harbor.co", phone: "+44 1234 567 890", buttonUrl: "https://harbor.co/shop" });
  });

  it("can remove contact details, and refuses unsafe links even when typed", () => {
    expect(sanitizeBrandSiteDraft(answer({ email: "" }), request("Remove the email")).draft.email).toBe("");
    const unsafe = sanitizeBrandSiteDraft(answer({ button_url: "javascript:alert(1)" }), request("button to javascript:alert(1)"));
    expect(unsafe.draft.buttonUrl).toBe("");
    expect(unsafe.inventedContact).toBe(true);
  });

  it("never hides every collection, and keeps text readable", () => {
    const { draft } = sanitizeBrandSiteDraft(
      answer({ hidden_collections: [1, 2, 3], background: "#111111", surface: "#1a1a1a", text: "#222222", accent: "#ffffff", accent_text: "#fefefe" }),
      request("Dark page"),
    );
    expect(draft.hiddenCollections).toEqual([]);
    expect(contrastRatio(draft.theme.text, draft.theme.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(draft.theme.text, draft.theme.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(draft.theme.accentText, draft.theme.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("clips long text to what the page allows", () => {
    const { draft } = sanitizeBrandSiteDraft(answer({ heading: "x".repeat(500), about_text: "y".repeat(5000), columns: 9 }), request("Long"));
    expect(draft.heading).toHaveLength(100);
    expect(draft.aboutText).toHaveLength(1500);
    expect(draft.columns).toBe(4);
  });

  it("is asked with the collections numbered, hidden ones marked, and the conversation so far", () => {
    const text = buildBrandSiteUserText(
      request("Make it darker", [
        { role: "owner", text: "Calm page" },
        { role: "assistant", text: "Done." },
      ]),
    );
    expect(text).toContain("1. Bathroom: 2 products - Basin Mixer (98 GBP), and 1 more");
    expect(text).toContain("3. Outlet [hidden]");
    expect(text).toContain("Owner: Calm page\nYou: Done.");
    expect(text).toContain("The owner's message:\nMake it darker");
  });
});

/* ---------------------------------------------------------------- saving */

describe("saving the website (local mode)", () => {
  async function setup() {
    const auth = createLocalAuth();
    await auth.signUp({ fullName: "Nina Grant", email: "nina@example.com", password: "passw0rd!" });
    const brands = createLocalBrands();
    const brand = await brands.create({ name: "Harbor Kitchens", slug: "harbor-kitchens", description: "" });
    return { auth, brands, brand, publish: createLocalPublish() };
  }

  it("starts every brand with the default website and goes live as soon as it's saved", async () => {
    const { brands, brand, publish } = await setup();
    expect(brand.site).toEqual(createDefaultBrandSite());

    const site = { ...brand.site, heading: "Fittings made to last", email: "hello@harbor.co", buttonUrl: "javascript:alert(1)" };
    const saved = await brands.saveSite(brand.id, site);
    expect(saved.site).toMatchObject({ heading: "Fittings made to last", email: "hello@harbor.co", buttonUrl: "" });

    const live = (await publish.getBrandSite("harbor-kitchens"))!;
    expect(live.brand.site.heading).toBe("Fittings made to last");
  });

  it("gives brands saved before websites existed the default website", async () => {
    const { brands, brand } = await setup();
    const db = readDb();
    delete (db.brands[0] as { site?: unknown }).site;
    localStorage.setItem("arcs.local.v1", JSON.stringify(db));
    expect((await brands.get(brand.id))?.site).toEqual(createDefaultBrandSite());
  });

  it("only the owner can change a brand's website", async () => {
    const { auth, brands, brand } = await setup();
    await auth.signOut();
    await auth.signUp({ fullName: "Sam Lee", email: "sam@example.com", password: "passw0rd!" });
    const error = await brands.saveSite(brand.id, brand.site).catch((e) => e);
    expect(error.code).toBe("not_found");
  });
});
