import { describe, expect, it } from "vitest";

import { STORE_PLATFORMS, STORE_SHOWS, storeGuide } from "@/lib/share/store-install";

const input = { origin: "https://placioo.app", brand: "oak-co", style: { label: "See it in your room", color: "#112233" } };

describe("online store setup", () => {
  it("gives every platform steps and code for every choice", () => {
    for (const { id: platform } of STORE_PLATFORMS) {
      for (const { id: show } of STORE_SHOWS) {
        const guide = storeGuide(platform, show, input);
        expect(guide.steps.length).toBeGreaterThan(1);
        const code = guide.code.map((c) => c.code).join("\n");
        expect(code).toContain("https://placioo.app/embed.js");
        expect(code.includes("data-placioo-ar")).toBe(show !== "viewer");
        expect(code.includes("data-placioo-model")).toBe(show !== "button");
      }
    }
  });

  it("reads Shopify's product field and shows nothing without it", () => {
    const [code] = storeGuide("shopify", "button", input).code;
    expect(code.code).toContain("product.metafields.placioo.ar");
    expect(code.code).toContain('data-placioo-ar="{{ placioo }}"');
    expect(code.code.trim().startsWith("{%- assign")).toBe(true);
    expect(code.code.trim().endsWith("{%- endif -%}")).toBe(true);
  });

  it("splits the viewer and button, and drops the viewer's own button, when both are wanted", () => {
    const code = storeGuide("shopify", "both", input).code;
    expect(code).toHaveLength(2);
    expect(code[0].code).toContain('data-ar="false"');
    expect(storeGuide("shopify", "viewer", input).code[0].code).not.toContain('data-ar="false"');
  });

  it("writes WooCommerce code that escapes the address and keeps the button style", () => {
    const [php] = storeGuide("woocommerce", "both", input).code;
    expect(php.code).toContain("esc_attr($ar)");
    expect(php.code).toContain("woocommerce_single_product_summary");
    expect(php.code).toContain("woocommerce_before_single_product_summary");
    expect(php.code).toContain('data-color="#112233"');
    expect(php.code).toContain("is_product()");
  });

  it("keeps a % in the button text from breaking WordPress's printf", () => {
    const [php] = storeGuide("woocommerce", "button", { ...input, style: { label: "100% real size", color: "#000000" } }).code;
    expect(php.code).toContain("100%% real size");
    expect(php.code.match(/%s/g)).toHaveLength(1);
  });

  it("escapes the button text", () => {
    const [code] = storeGuide("custom", "button", { ...input, style: { label: 'Try "it" <now>', color: "red" } }).code;
    expect(code.code).toContain('data-label="Try &quot;it&quot; &lt;now&gt;"');
    expect(code.code).not.toContain("data-color");
  });
});
