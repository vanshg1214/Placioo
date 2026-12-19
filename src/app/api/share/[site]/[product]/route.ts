import { findSharedProduct } from "@/lib/catalog/snapshot";
import { env } from "@/lib/env";
import { PUBLIC_ROUTES } from "@/lib/constants";
import { getProductSnapshot } from "@/lib/share/server";
import { toShareData } from "@/lib/share/share-data";

export const dynamic = "force-dynamic";

// Read by embed.js on customers' websites, so any site may ask. Only public data is returned.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** A shared product's public AR data, for an AR button embedded on another website. */
export async function GET(request: Request, ctx: RouteContext<"/api/share/[site]/[product]">) {
  const { site, product: slug } = await ctx.params;
  const origin = new URL(request.url).origin;

  if (env.backend !== "supabase") {
    // Local development mode keeps shared data in the browser: the button falls back to the product page.
    return Response.json(
      { mode: "local", pageUrl: `${origin}${PUBLIC_ROUTES.product(site.toLowerCase(), slug)}` },
      { headers: { ...CORS, "Cache-Control": "no-store" } },
    );
  }

  let snapshot;
  try {
    snapshot = await getProductSnapshot(site, slug);
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers: { ...CORS, "Cache-Control": "no-store" } });
  }
  const product = snapshot && findSharedProduct(snapshot, slug);
  if (!snapshot || !product) {
    return Response.json({ error: "not_found" }, { status: 404, headers: { ...CORS, "Cache-Control": "public, max-age=30" } });
  }
  return Response.json(toShareData(snapshot, product, origin), {
    // Short cache: an update or a takedown reaches every website within a minute.
    headers: { ...CORS, "Cache-Control": "public, max-age=60, s-maxage=60" },
  });
}
