import type { CSSProperties } from "react";

import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import { createDefaultCatalogConfig } from "@/lib/catalog/schema";

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const SANS = 'var(--font-geist), ui-sans-serif, system-ui, sans-serif';

/** CSS variables for a public page: the catalogue's colours when there is one, a neutral look otherwise. */
export function publicThemeStyle(snapshot: ShareSnapshot): CSSProperties {
  const catalogue = snapshot.catalogue ?? createDefaultCatalogConfig().catalogue;
  const { background, surface, text, accent, accentText } = catalogue.theme;
  return {
    "--pub-bg": background,
    "--pub-surface": surface,
    "--pub-text": text,
    "--pub-accent": accent,
    "--pub-accent-text": accentText,
    "--pub-font": catalogue.font === "serif" ? SERIF : SANS,
    background,
    color: text,
    fontFamily: catalogue.font === "serif" ? SERIF : SANS,
  } as CSSProperties;
}

export function formatPrice(price: number | null, currency: string): string | null {
  if (price === null) return null;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: price % 1 === 0 ? 0 : 2 }).format(price);
  } catch {
    return `${price} ${currency}`;
  }
}
