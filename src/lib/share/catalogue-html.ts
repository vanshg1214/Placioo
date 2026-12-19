import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import { PUBLIC_ROUTES } from "@/lib/constants";

/**
 * The catalogue as one self-contained HTML file the owner can host anywhere
 * (or hand to their web designer). Text, layout and colours are in the file;
 * each 3D view is the hosted embed and each AR button uses embed.js, so models
 * and AR keep working, and update when the owner updates their links.
 */

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const isHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);
const color = (value: string, fallback: string) => (isHex(value) ? value : fallback);

function price(amount: number | null, currency: string): string | null {
  if (amount === null) return null;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

export function catalogueFileName(snapshot: ShareSnapshot): string {
  return `${snapshot.site.brand.slug}-${snapshot.site.slug}-catalogue.html`;
}

export function buildCatalogueHtml(snapshot: ShareSnapshot, origin: string): string {
  const catalogue = snapshot.catalogue;
  if (!catalogue) throw new Error("This project has no catalogue page yet.");

  const byId = new Map(snapshot.products.map((p) => [p.id, p]));
  const products = catalogue.productIds.flatMap((id) => byId.get(id) ?? []);
  const theme = {
    background: color(catalogue.theme.background, "#ffffff"),
    surface: color(catalogue.theme.surface, "#f4f4f5"),
    text: color(catalogue.theme.text, "#18181b"),
    accent: color(catalogue.theme.accent, "#18181b"),
    accentText: color(catalogue.theme.accentText, "#ffffff"),
  };
  const heading = catalogue.heading || snapshot.site.name;
  const layout = catalogue.layout;
  const site = snapshot.site.brand.slug;

  const items = products
    .map((product) => {
      const embed = `${origin}${PUBLIC_ROUTES.embedModel(site, product.slug)}?ar=0`;
      const page = `${origin}${PUBLIC_ROUTES.product(site, product.slug)}`;
      const cost = catalogue.showPrice ? price(product.price, product.currency) : null;
      return [
        `    <article class="item">`,
        `      <div class="view"><iframe src="${escapeHtml(embed)}" title="${escapeHtml(product.name)} in 3D" loading="lazy" allow="xr-spatial-tracking; fullscreen" allowfullscreen></iframe></div>`,
        `      <div class="details">`,
        `        <h2><a href="${escapeHtml(page)}">${escapeHtml(product.name)}</a></h2>`,
        cost ? `        <p class="price">${escapeHtml(cost)}</p>` : "",
        product.description.trim() ? `        <p class="description">${escapeHtml(product.description.trim())}</p>` : "",
        product.ar
          ? `        <div data-placioo-ar="${escapeHtml(`${site}/${product.slug}`)}" data-label="${escapeHtml(snapshot.site.arLabel)}" data-color="${theme.accent}" data-text-color="${theme.accentText}" data-shape="rounded"></div>`
          : "",
        `      </div>`,
        `    </article>`,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const columns = layout === "grid" ? catalogue.columns : 1;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(heading)}</title>
  ${catalogue.intro ? `<meta name="description" content="${escapeHtml(catalogue.intro.slice(0, 200))}">` : ""}
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; background: ${theme.background}; color: ${theme.text}; font-family: ${catalogue.font === "serif" ? SERIF : SANS}; line-height: 1.5; -webkit-font-smoothing: antialiased; }
    .wrap { max-width: 72rem; margin-inline: auto; padding-inline: 1.25rem; }
    header { padding: 4rem 0 2.5rem; }
    h1 { margin: 0; max-width: 48rem; font-size: clamp(2rem, 4vw, 2.75rem); line-height: 1.1; letter-spacing: -0.025em; }
    .intro { margin: 1rem 0 0; max-width: 42rem; font-size: 1rem; opacity: .72; white-space: pre-line; }
    main { display: grid; gap: ${layout === "showcase" ? "4rem" : layout === "list" ? "1.5rem" : "2.5rem 1.5rem"}; padding-bottom: 4rem; }
    @media (min-width: 640px) { main { grid-template-columns: repeat(${Math.min(columns, 2)}, minmax(0, 1fr)); } }
    @media (min-width: 1024px) { main { grid-template-columns: repeat(${Math.min(columns, 3)}, minmax(0, 1fr)); } }
    @media (min-width: 1280px) { main { grid-template-columns: repeat(${columns}, minmax(0, 1fr)); } }
    .view { overflow: hidden; border-radius: 1rem; background: ${theme.surface}; aspect-ratio: ${layout === "showcase" ? "16 / 10" : "1 / 1"}; }
    .view iframe { display: block; width: 100%; height: 100%; border: 0; }
    .details { margin-top: 1rem; }
    h2 { margin: 0; font-size: ${layout === "showcase" ? "1.5rem" : "1.125rem"}; letter-spacing: -0.01em; }
    h2 a { color: inherit; text-decoration: none; }
    h2 a:hover { opacity: .7; }
    .price { margin: .25rem 0 0; font-weight: 500; opacity: .8; }
    .description { margin: .5rem 0 0; font-size: .9375rem; opacity: .72; }
    [data-placioo-ar] { margin-top: 1rem; }
${
  layout === "list"
    ? `    .item { background: ${theme.surface}; border-radius: 1rem; padding: 1rem; }
    @media (min-width: 640px) { .item { display: grid; grid-template-columns: 16rem 1fr; gap: 1.5rem; align-items: center; } .item .details { margin-top: 0; } }`
    : layout === "showcase"
      ? `    @media (min-width: 1024px) { .item { display: grid; grid-template-columns: 1.4fr 1fr; gap: 3rem; align-items: center; } .item .details { margin-top: 0; } }`
      : ""
}
  </style>
</head>
<body>
  <header class="wrap">
    <h1>${escapeHtml(heading)}</h1>
    ${catalogue.intro ? `<p class="intro">${escapeHtml(catalogue.intro)}</p>` : ""}
  </header>
  <main class="wrap">
${items}
  </main>
  <script src="${origin}${PUBLIC_ROUTES.embedScript}" async></script>
</body>
</html>
`;
}
