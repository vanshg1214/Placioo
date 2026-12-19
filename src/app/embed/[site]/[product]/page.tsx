import type { Metadata } from "next";

import { EmbedView } from "@/components/share/public/embed-view";
import { getProductSnapshot } from "@/lib/share/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: true } };

/**
 * The bare 3D viewer, for an <iframe> on someone else's website.
 * Options in the address: ?ar=0 hides the AR button, ?rotate=1 turns the
 * model slowly, ?bg=transparent lets the host page show through.
 */
export default async function EmbedRoute({ params, searchParams }: PageProps<"/embed/[site]/[product]">) {
  const [{ site, product }, query] = await Promise.all([params, searchParams]);
  const initial = await getProductSnapshot(site, product);
  return (
    <EmbedView
      brand={site.toLowerCase()}
      productSlug={product.toLowerCase()}
      initial={initial}
      options={{ ar: query.ar !== "0", rotate: query.rotate === "1", transparent: query.bg === "transparent" }}
    />
  );
}
