/**
 * Picks a free name for a copy: "Name (copy)", then "Name (copy 2)", …
 * Comparison is case-insensitive and the result never exceeds `max` characters.
 */
export function copyName(base: string, taken: Iterable<string>, max = 40): string {
  const used = new Set([...taken].map((name) => name.toLowerCase()));

  for (let attempt = 1; ; attempt += 1) {
    const suffix = attempt === 1 ? " (copy)" : ` (copy ${attempt})`;
    const candidate = `${base.slice(0, max - suffix.length).trimEnd()}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}
