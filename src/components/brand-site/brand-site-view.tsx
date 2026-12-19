"use client";

import { Box } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { contrastRatio } from "@/lib/ai/catalogue";
import { displayUrl, orderCollections, safeEmail, safePhone, safeUrl, type BrandSiteConfig } from "@/lib/brand-site/schema";
import type { BrandSite, ShareSnapshot } from "@/lib/catalog/snapshot";
import { APP_NAME, PUBLIC_ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/components/share/public/public-theme";

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const SANS = "var(--font-geist), ui-sans-serif, system-ui, sans-serif";

const COLUMNS: Record<BrandSiteConfig["columns"], string> = {
  2: "grid-cols-1 @lg:grid-cols-2",
  3: "grid-cols-2 @3xl:grid-cols-3",
  4: "grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4",
};

const SHAPES: Record<BrandSiteConfig["imageShape"], string> = {
  square: "aspect-square",
  portrait: "aspect-[4/5]",
  landscape: "aspect-[4/3]",
};

/** Lines and quiet text are mixed from the text colour, so they suit any theme. */
const line = "color-mix(in srgb, var(--pub-text) 14%, transparent)";

function themeStyle(config: BrandSiteConfig): CSSProperties {
  const { background, surface, text, accent, accentText } = config.theme;
  const font = config.font === "serif" ? SERIF : SANS;
  return {
    "--pub-bg": background,
    "--pub-surface": surface,
    "--pub-text": text,
    "--pub-accent": accent,
    "--pub-accent-text": accentText,
    // Accent-coloured text only where it reads well on the page; otherwise the text colour.
    "--pub-link": contrastRatio(accent, background) >= 4.5 ? accent : text,
    background,
    color: text,
    fontFamily: font,
  } as CSSProperties;
}

/**
 * A brand's website: hero, each visible collection with its products, an
 * optional about section and the contact details. Used for the public page and
 * for the live preview while editing (`preview` keeps visitors' links from
 * navigating away from the editor).
 *
 * Sizes follow the width of the page's container, not the window, so the
 * editor's phone preview shows exactly what a phone shows.
 */
export function BrandSiteView({ site, config, preview = false }: { site: BrandSite; config: BrandSiteConfig; preview?: boolean }) {
  const collections = orderCollections(site.collections, config, (c) => c.site.slug).filter((c) => c.products.length > 0);
  const heading = config.heading.trim() || site.brand.name;
  const intro = config.intro.trim() || site.brand.description;
  const centered = config.heroAlign === "center";
  // Drafts in the editor may hold half-typed values: only valid links are ever shown.
  const buttonUrl = safeUrl(config.buttonUrl);
  const email = safeEmail(config.email);
  const phone = safePhone(config.phone);
  const website = safeUrl(config.website);
  const address = config.address.trim();
  const button = config.buttonLabel.trim() && buttonUrl ? { label: config.buttonLabel.trim(), url: buttonUrl } : null;
  const contact = [
    email && { label: email, href: `mailto:${email}` },
    phone && { label: phone, href: `tel:${phone.replace(/[^\d+]/g, "")}` },
    website && { label: displayUrl(website), href: website },
    address && { label: address, href: null },
  ].filter((item): item is { label: string; href: string | null } => Boolean(item));

  return (
    <div data-public className={cn("@container", !preview && "min-h-dvh")} style={themeStyle(config)}>
      {config.showNav && (
        <header className="border-b" style={{ borderColor: line }}>
          <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-4 @3xl:px-8">
            <span className="shrink-0 text-[0.9375rem] font-semibold tracking-[-0.01em]">{site.brand.name}</span>
            {collections.length > 1 && (
              <nav aria-label="Collections" className="-my-2 ml-auto flex min-w-0 gap-5 overflow-x-auto py-2 text-sm">
                {collections.map((collection) => (
                  <a key={collection.site.slug} href={`#c-${collection.site.slug}`} className="shrink-0 opacity-70 hover:opacity-100">
                    {collection.site.name}
                  </a>
                ))}
              </nav>
            )}
          </div>
        </header>
      )}

      <section className={cn("mx-auto max-w-6xl px-5 pt-14 pb-12 @3xl:px-8 @3xl:pt-24 @3xl:pb-16", centered && "text-center")}>
        <h1
          className={cn(
            "text-[2.125rem] leading-[1.08] font-semibold tracking-[-0.03em] text-balance @3xl:text-[3.25rem]",
            centered ? "mx-auto max-w-4xl" : "max-w-4xl",
          )}
        >
          {heading}
        </h1>
        {intro && (
          <p className={cn("mt-5 max-w-2xl text-[1.0625rem] leading-relaxed whitespace-pre-line opacity-75", centered && "mx-auto")}>
            {intro}
          </p>
        )}
        {button && (
          <Link
            href={button.url}
            preview={preview}
            external
            className="mt-8 inline-flex h-11 items-center rounded-full px-6 text-[0.9375rem] font-medium hover:opacity-90"
            style={{ background: "var(--pub-accent)", color: "var(--pub-accent-text)" }}
          >
            {button.label}
          </Link>
        )}
      </section>

      <main className="mx-auto max-w-6xl space-y-16 px-5 pb-20 @3xl:px-8">
        {collections.map((collection) => (
          <CollectionSection key={collection.site.slug} collection={collection} config={config} preview={preview} />
        ))}
        {collections.length === 0 && (
          <p className="opacity-60">{preview ? "Products appear here once a collection's links are live." : "No products to show yet."}</p>
        )}
      </main>

      {config.aboutText.trim() && (
        <section className="border-t" style={{ borderColor: line }}>
          <div className="mx-auto grid max-w-6xl gap-4 px-5 py-14 @3xl:grid-cols-[1fr_2fr] @3xl:gap-12 @3xl:px-8 @3xl:py-20">
            <h2 className="text-2xl font-semibold tracking-[-0.02em]">{config.aboutHeading.trim() || `About ${site.brand.name}`}</h2>
            <p className="max-w-2xl text-[1.0625rem] leading-relaxed whitespace-pre-line opacity-80">{config.aboutText.trim()}</p>
          </div>
        </section>
      )}

      <footer className="border-t" style={{ borderColor: line }}>
        <div className="mx-auto max-w-6xl px-5 py-10 @3xl:px-8">
          <div className="flex flex-col gap-6 @3xl:flex-row @3xl:items-start @3xl:justify-between">
            <p className="font-semibold">{site.brand.name}</p>
            {contact.length > 0 && (
              <ul className="flex flex-col gap-2 text-sm @3xl:items-end">
                {contact.map((item) => (
                  <li key={item.label} className="opacity-80">
                    {item.href ? (
                      <Link href={item.href} preview={preview} external={item.href.startsWith("http")} className="hover:opacity-70">
                        {item.label}
                      </Link>
                    ) : (
                      item.label
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="mt-10 text-[0.6875rem] opacity-45">3D and AR by {APP_NAME}</p>
        </div>
      </footer>
    </div>
  );
}

function CollectionSection({ collection, config, preview }: { collection: ShareSnapshot; config: BrandSiteConfig; preview: boolean }) {
  const brand = collection.site.brand.slug;

  return (
    <section id={`c-${collection.site.slug}`} aria-labelledby={`c-${collection.site.slug}-title`} className="scroll-mt-6">
      <div className="mb-6 flex items-baseline justify-between gap-4 border-b pb-3" style={{ borderColor: line }}>
        <h2 id={`c-${collection.site.slug}-title`} className="text-xl font-semibold tracking-[-0.015em] @3xl:text-2xl">
          {collection.site.name}
        </h2>
        {collection.catalogue && (
          <Link href={PUBLIC_ROUTES.collection(brand, collection.site.slug)} preview={preview} className="shrink-0 text-sm opacity-70 hover:opacity-100">
            View all in 3D
          </Link>
        )}
      </div>
      <ul className={cn("grid gap-x-5 gap-y-9", COLUMNS[config.columns])}>
        {collection.products.map((product) => {
          const price = config.showPrices ? formatPrice(product.price, product.currency) : null;
          return (
            <li key={product.id}>
              <Link href={PUBLIC_ROUTES.product(brand, product.slug)} preview={preview} className="group block">
                <div
                  className={cn("flex items-center justify-center overflow-hidden rounded-xl", SHAPES[config.imageShape])}
                  style={{ background: "var(--pub-surface)" }}
                >
                  {product.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- public files of any size, from storage
                    <img
                      src={product.posterUrl}
                      alt=""
                      loading="lazy"
                      className="size-full object-contain transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                    />
                  ) : (
                    <Box className="size-8 opacity-40" aria-hidden />
                  )}
                </div>
                <p className="mt-3 text-[0.9375rem] font-medium">{product.name}</p>
                {price && <p className="mt-0.5 text-sm opacity-70">{price}</p>}
                <p className="mt-1.5 text-[0.8125rem] font-medium" style={{ color: "var(--pub-link)" }}>
                  View in 3D and AR
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A link on the page. In the editor's preview it opens in a new tab, so the editor stays put. */
function Link({
  href,
  preview,
  external = false,
  className,
  style,
  children,
}: {
  href: string;
  preview: boolean;
  external?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const newTab = preview || external;
  return (
    <a href={href} className={className} style={style} {...(newTab && { target: "_blank", rel: "noreferrer" })}>
      {children}
    </a>
  );
}
