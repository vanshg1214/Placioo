import { Resolver } from "node:dns/promises";

import { appHost, DNS_TARGETS, normalizeDomain, type DomainCheck } from "@/lib/domains";

/**
 * Checks a brand's custom domain: does its DNS point at the app's hosting, and
 * does the app answer on it over HTTPS? Only public information is involved,
 * and the domain is fetched only once its DNS points at the hosting, so this
 * can't be used to reach other servers.
 */
const VERCEL_CNAME = /(^|\.)vercel-dns(-\d+)?\.com$/;

async function lookup(domain: string): Promise<{ cnames: string[]; addresses: string[] }> {
  const resolver = new Resolver({ timeout: 4000, tries: 2 });
  const [cnames, addresses] = await Promise.all([
    resolver.resolveCname(domain).catch(() => [] as string[]),
    resolver.resolve4(domain).catch(() => [] as string[]),
  ]);
  return { cnames: cnames.map((c) => c.toLowerCase().replace(/\.$/, "")), addresses };
}

export async function GET(request: Request) {
  const input = new URL(request.url).searchParams.get("domain") ?? "";
  const parsed = normalizeDomain(input, appHost());
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });
  const { domain } = parsed;

  const { cnames, addresses } = await lookup(domain);
  const target = DNS_TARGETS.cname.toLowerCase();
  const pointsHere =
    cnames.some((c) => c === target || VERCEL_CNAME.test(c)) || (cnames.length === 0 && addresses.includes(DNS_TARGETS.a));

  let result: DomainCheck;
  if (cnames.length === 0 && addresses.length === 0) result = { status: "dns-missing" };
  else if (!pointsHere) result = { status: "dns-elsewhere", found: [...cnames, ...addresses].slice(0, 4) };
  else {
    try {
      const response = await fetch(`https://${domain}/api/domains/ping`, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(6000) });
      const body: unknown = response.ok ? await response.json().catch(() => null) : null;
      result =
        body && typeof body === "object" && (body as { app?: unknown }).app === "placioo"
          ? { status: "connected" }
          : { status: "pending", detail: "The DNS is right, but the app doesn't answer on this domain yet. Add it to the hosting project." };
    } catch {
      result = { status: "pending", detail: "The DNS is right. The secure (HTTPS) certificate is usually ready a few minutes after the domain is added to the hosting." };
    }
  }
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
