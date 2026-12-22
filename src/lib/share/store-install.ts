import { scriptTag } from "./snippets";

/**
 * Setting up a whole online store once, instead of pasting code on every page.
 *
 * Every product page of a store shares one layout, so the code goes into that
 * layout once, and reads which product to show from a field on the product
 * (its "address": `brand/product`). Products without an address show nothing.
 */

export type StoreShow = "button" | "viewer" | "both";
export type StorePlatform = "shopify" | "woocommerce" | "webflow" | "builders" | "custom";

export const STORE_SHOWS: ReadonlyArray<{ id: StoreShow; label: string; hint: string }> = [
  { id: "button", label: "AR button", hint: "A button next to Add to cart. The store keeps its own photos." },
  { id: "viewer", label: "3D viewer", hint: "The product in 3D, with an AR button on it." },
  { id: "both", label: "3D viewer and AR button", hint: "The 3D viewer in one place, the AR button in another." },
];

export const STORE_PLATFORMS: ReadonlyArray<{ id: StorePlatform; label: string }> = [
  { id: "shopify", label: "Shopify" },
  { id: "woocommerce", label: "WooCommerce" },
  { id: "webflow", label: "Webflow" },
  { id: "builders", label: "Wix and Squarespace" },
  { id: "custom", label: "Own website" },
];

export interface StoreButtonStyle {
  label: string;
  color: string;
}

export interface StoreCode {
  /** Shown above the code. */
  label: string;
  code: string;
}

export interface StoreGuide {
  steps: string[];
  code: StoreCode[];
  /** Said after the code, when there is something worth knowing. */
  note?: string;
}

const attr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The two pieces of HTML, with `address` written as the platform needs it (a template tag, or a real address). */
function pieces(address: string, style: StoreButtonStyle, show: StoreShow) {
  const label = style.label.trim().slice(0, 40);
  const button = `<div data-placioo-ar="${address}"${label ? ` data-label="${attr(label)}"` : ""}${/^#[0-9a-f]{6}$/i.test(style.color) ? ` data-color="${style.color}"` : ""}></div>`;
  // With a separate AR button, the viewer doesn't need its own.
  const viewer = `<div data-placioo-model="${address}" data-height="480"${show === "both" ? ' data-ar="false"' : ""}></div>`;
  return { button, viewer };
}

function codeFor(show: StoreShow, wrap: (html: string) => string, address: string, style: StoreButtonStyle, origin: string): StoreCode[] {
  const { button, viewer } = pieces(address, style, show);
  const script = scriptTag(origin);
  if (show === "button") return [{ label: "AR button", code: wrap(`${button}\n${script}`) }];
  if (show === "viewer") return [{ label: "3D viewer", code: wrap(`${viewer}\n${script}`) }];
  return [
    { label: "3D viewer: where the product picture usually is", code: wrap(`${viewer}\n${script}`) },
    { label: "AR button: next to Add to cart", code: wrap(`${button}\n${script}`) },
  ];
}

export function storeGuide(platform: StorePlatform, show: StoreShow, input: { origin: string; brand: string; style: StoreButtonStyle }): StoreGuide {
  const { origin, brand, style } = input;
  const example = `${brand}/product-address`;
  const blocks = show === "both" ? "two Custom Liquid blocks, one for each code" : "a Custom Liquid block";

  switch (platform) {
    case "shopify":
      return {
        steps: [
          "In Shopify, open Settings, then Custom data, then Products, and choose Add definition. Name it “AR product”, set Namespace and key to placioo.ar, choose the type Single line text, and save. This is done once.",
          `Open Online Store, then Themes, then Customize, and switch to the Products page template. Add ${blocks} where it should appear, paste the code, and save. This is done once too.`,
          `For each product, open it in Shopify and fill in “AR product” at the bottom with its address, for example ${example}. It shows up straight away. Products left empty show nothing.`,
        ],
        code: codeFor(
          show,
          (html) => `{%- assign placioo = product.metafields.placioo.ar -%}\n{%- if placioo != blank -%}\n${html}\n{%- endif -%}`,
          "{{ placioo }}",
          style,
          origin,
        ),
        note: "Product addresses are the same as their Shopify handles? Then skip the custom field and replace {{ placioo }} with " + `${brand}/{{ product.handle }}. Products that aren't shared hide the button by themselves.`,
      };
    case "woocommerce":
      return {
        steps: [
          "Ask your developer to add the code below to the theme's functions.php (or a code snippets plugin). This is done once.",
          "For each product, edit it in WordPress, open Custom fields (in Screen options if it's hidden), and add the field placioo_ar with the product's address as the value, for example " + `${example}.`,
          "No developer? Paste the product's own code from its Share window into its description instead, on the Text tab.",
        ],
        code: [{ label: "functions.php", code: wooPhp(show, style, origin) }],
      };
    case "webflow":
      return {
        steps: [
          "In your Products collection (CMS or Ecommerce), add a Plain text field called “AR product”. This is done once.",
          "On the product template page, add an Embed element where it should appear and paste the code. Select “product-address” in the code and replace it with the AR product field, using Add field. This is done once too.",
          `For each product, fill in “AR product” with its address, for example ${example}, and publish.`,
        ],
        code: codeFor(show, (html) => html, `${brand}/product-address`, style, origin),
      };
    case "builders":
      return {
        steps: [
          "Wix and Squarespace use one layout for all product pages and can't fill in a different product without extra code, so add it product by product.",
          "Wix: on the product's page, choose Add, then Embed code, then Embed HTML. Squarespace: add a Code block to the product's Additional info, if your plan allows it.",
          "Paste the product's own code from its Share window. If the AR button doesn't show, use the version for sites that don't allow scripts.",
        ],
        code: codeFor(show, (html) => html, example, style, origin),
        note: "Or send the product link and QR code: they work everywhere, no website change needed.",
      };
    case "custom":
      return {
        steps: [
          "Add the script once, anywhere on the page (or in your site's layout), and put the code where each piece should appear.",
          "Fill in each product's address from your own product data, for example " + `${example}. Store it next to your SKU.`,
          "Pages that change without reloading (React, Vue, Next.js) are handled: new elements are found by themselves. Call window.Placioo.scan() to check straight away.",
          `Need the data itself? ${origin}/api/share/<address> returns the product's links as JSON.`,
        ],
        code: codeFor(show, (html) => html, "{{ product.placioo_address }}", style, origin),
      };
  }
}

function wooPhp(show: StoreShow, style: StoreButtonStyle, origin: string): string {
  // printf fills in the address; any other % (in the button text) must be doubled.
  const fill = (html: string) => html.replace(/%/g, "%%").replace("@ADDRESS@", "%s");
  const raw = pieces("@ADDRESS@", style, show);
  const [button, viewer] = [fill(raw.button), fill(raw.viewer)];
  const php = (html: string) => `'${html.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  const hook = (where: string, priority: number, html: string) =>
    `add_action('${where}', function () {\n  $ar = get_post_meta(get_the_ID(), 'placioo_ar', true);\n  if ($ar) printf(${php(html)}, esc_attr($ar));\n}, ${priority});`;
  const parts = [`// ${"3D and AR for products with a placioo_ar field"}`];
  if (show !== "button") parts.push(hook("woocommerce_before_single_product_summary", 25, viewer));
  if (show !== "viewer") parts.push(hook("woocommerce_single_product_summary", 35, button));
  parts.push(`add_action('wp_footer', function () {\n  if (is_product()) echo ${php(scriptTag(origin))};\n});`);
  return parts.join("\n\n");
}
