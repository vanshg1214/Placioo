import { NextResponse, type NextRequest } from "next/server";

import { customDomainPath, isAppHost } from "@/lib/domains";
import { updateSession } from "@/lib/supabase/proxy-session";

/** The app's own hosts: requests on these never look up a brand domain. */
const APP_HOSTS = [process.env.NEXT_PUBLIC_SITE_URL, process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_BRANCH_URL]
  .flatMap((value) => {
    if (!value?.trim()) return [];
    try {
      return [new URL(value.includes("://") ? value : `https://${value}`).hostname.toLowerCase()];
    } catch {
      return [];
    }
  });

const CACHE_MS = 60_000;
const domainCache = new Map<string, { brand: string | null; expires: number }>();

/** Which brand's website this host shows (cached for a minute), or null. */
async function brandForDomain(host: string): Promise<string | null> {
  const cached = domainCache.get(host);
  if (cached && cached.expires > Date.now()) return cached.brand;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (process.env.NEXT_PUBLIC_DATA_BACKEND?.trim() !== "supabase" || !url || !key) return null;

  let brand: string | null = null;
  try {
    const response = await fetch(`${url}/rest/v1/rpc/brand_for_domain`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_domain: host }),
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const value: unknown = await response.json();
      brand = typeof value === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) ? value : null;
    }
  } catch {
    // The database didn't answer: treat the host as the app itself, and try again next time.
    return null;
  }
  if (domainCache.size > 5000) domainCache.clear();
  domainCache.set(host, { brand, expires: Date.now() + CACHE_MS });
  return brand;
}

export async function proxy(request: NextRequest) {
  const hostHeader = request.headers.get("host");
  if (!isAppHost(hostHeader, APP_HOSTS)) {
    const host = hostHeader!.toLowerCase().replace(/:\d+$/, "");
    const brand = await brandForDomain(host);
    // Only a connected domain is rewritten. Anything else is served as the app, so a
    // deployment on an address missing from NEXT_PUBLIC_SITE_URL still works.
    if (brand) {
      const target = customDomainPath(brand, request.nextUrl.pathname);
      if (target) {
        const url = request.nextUrl.clone();
        url.pathname = target;
        return NextResponse.rewrite(url);
      }
      return NextResponse.next();
    }
  }
  return updateSession(request);
}

export const config = {
  // Skip static assets, image optimisation and public pages (/p, /embed, /api/share, /embed.js: anonymous
  // visitors, often inside other websites, no session to refresh); everything else needs a fresh session.
  // A brand's own domain is handled above: its "/" and "/<product>" pass through here.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|p/|kit/|embed/|embed\\.js|api/share/|api/track|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|glb|gltf|hdr|usdz)$).*)"],
};
