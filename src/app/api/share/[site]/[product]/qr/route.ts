import QRCode from "qrcode";

import { validateSiteSlug } from "@/lib/catalog/slug";
import { PUBLIC_ROUTES } from "@/lib/constants";
import { qrTargetUrl } from "@/lib/share/qr-target";

/**
 * A QR code (SVG) that opens a shared product on a phone, ready to start AR.
 * It only ever encodes this app's own product address, never an arbitrary URL.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/share/[site]/[product]/qr">) {
  const { site, product } = await ctx.params;
  if (validateSiteSlug(site.toLowerCase()) || !/^[a-z0-9-]{1,120}$/i.test(product)) {
    return new Response("Not found", { status: 404 });
  }
  const target = qrTargetUrl(new URL(PUBLIC_ROUTES.product(site.toLowerCase(), product), request.url).toString());
  const svg = await QRCode.toString(target, { type: "svg", margin: 1, color: { dark: "#0a0a0b", light: "#ffffff" } });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
