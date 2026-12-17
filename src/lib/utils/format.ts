const dateFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const relativeFormatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const UNITS: ReadonlyArray<{ unit: Intl.RelativeTimeFormatUnit; ms: number }> = [
  { unit: "year", ms: 365 * 24 * 60 * 60 * 1000 },
  { unit: "month", ms: 30 * 24 * 60 * 60 * 1000 },
  { unit: "week", ms: 7 * 24 * 60 * 60 * 1000 },
  { unit: "day", ms: 24 * 60 * 60 * 1000 },
  { unit: "hour", ms: 60 * 60 * 1000 },
  { unit: "minute", ms: 60 * 1000 },
];

export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

/** "2 hours ago", "yesterday", "just now". `now` is injectable for tests. */
export function formatRelativeTime(iso: string, now: number = Date.now()): string {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);

  if (abs < 45 * 1000) return "just now";

  for (const { unit, ms } of UNITS) {
    if (abs >= ms || unit === "minute") {
      return relativeFormatter.format(Math.round(diff / ms), unit);
    }
  }
  return formatDate(iso);
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}

export function getInitials(name: string | null | undefined, fallback = "?"): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/** "12.4 MB", "820 KB". Uses 1024-based units, as file managers do. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** "1.2M", "84.5k", "950" — compact counts for polygon budgets. */
export function formatCompact(value: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

/** Price with a currency code, e.g. 1299 + "USD" → "$1,299.00". Falls back to "1299 XYZ". */
export function formatPrice(price: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).format(price);
  } catch {
    return `${price} ${currency}`;
  }
}

/** Real-world size from glTF metres: "42.6 × 6.3 × 2.8 cm" or "1.20 × 0.80 × 0.75 m". */
export function formatDimensions(size: readonly [number, number, number]): string {
  const useCentimetres = Math.max(...size) < 1;
  const scale = useCentimetres ? 100 : 1;
  const digits = useCentimetres ? 1 : 2;
  return `${size.map((value) => (value * scale).toFixed(digits)).join(" × ")} ${useCentimetres ? "cm" : "m"}`;
}

/** The three real-world dimensions as separate numbers plus a shared unit, for stat tiles. */
export function dimensionParts(size: readonly [number, number, number]): { values: string[]; unit: "cm" | "m" } {
  const useCentimetres = Math.max(...size) < 1;
  const scale = useCentimetres ? 100 : 1;
  const digits = useCentimetres ? 1 : 2;
  return { values: size.map((value) => (value * scale).toFixed(digits)), unit: useCentimetres ? "cm" : "m" };
}
